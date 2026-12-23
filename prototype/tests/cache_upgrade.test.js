"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { listLocalAssetPaths } = require("../tools/asset_version_logic.js");

const swSource = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
const indexHtml = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("sw.js: instalação atômica guarda index.html e todos os CSS/JS locais antes de assumir", () => {
  const sandbox = { self: { registration: { scope: "https://exemplo.test/app/" }, addEventListener() {}, skipWaiting() {} }, URL, caches: {}, fetch() {} };
  vm.createContext(sandbox);
  vm.runInContext(swSource.slice(swSource.indexOf("function listCoreAssetUrls"), swSource.indexOf('self.addEventListener("install"')), sandbox);
  const urls = sandbox.listCoreAssetUrls(indexHtml);
  const expected = listLocalAssetPaths(indexHtml);
  assert.ok(expected.length > 100, "o index carrega muitos scripts locais");
  assert.equal(urls.length, expected.length, "nenhum CSS/JS local ficou fora da lista");
  assert.ok(urls.every((url) => url.startsWith("https://exemplo.test/app/") && /\?v=[0-9a-f]+$/.test(url)), "cada item leva o carimbo ?v= igual ao do index");
  assert.match(swSource, /installEvent\.waitUntil\(caches\.open\(OFFLINE_CACHE_NAME\)/);
  assert.match(swSource, /if \(!assetResponse\.ok\) \{ throw new Error/, "um arquivo faltando derruba a instalação (o cache antigo continua valendo)");
});
/* Roda o sw.js inteiro com rede e cache falsos: a página nova não pode entrar no cache sem os arquivos que ela pede. */
async function navigateWithSw(missing) {
  const scope = "https://exemplo.test/app/";
  const stored = new Map([[scope + "index.html", "HTML antigo"]]);
  const handlers = {};
  const response = (body) => ({ ok: true, clone() { return response(body); }, text: async () => body });
  const cache = { match: async (url) => stored.get(url), put: async (url, value) => { stored.set(typeof url === "string" ? url : url.url, await value.text()); } };
  const html = '<script src="src/a.js?v=1"></script><script src="src/b.js?v=1"></script>';
  const sandbox = {
    self: { registration: { scope }, location: { origin: "https://exemplo.test" }, addEventListener(name, fn) { handlers[name] = fn; }, skipWaiting() {} },
    URL, Response: { error: () => "erro" }, caches: { open: async () => cache, match: async (url) => stored.get(url) },
    fetch: async (request) => { const url = typeof request === "string" ? request : request.url; if (missing && url.includes(missing)) { throw new Error("sem rede"); } return response(url === scope ? html : "js"); }
  };
  vm.runInNewContext(swSource, sandbox);
  const pending = [];
  handlers.fetch({ request: { method: "GET", mode: "navigate", url: scope }, respondWith(p) { pending.push(p); }, waitUntil(p) { pending.push(p); } });
  await Promise.all(pending);
  return stored;
}

test("sw.js: deploy interrompido não troca o HTML guardado", async () => {
  const stored = await navigateWithSw("src/b.js");
  assert.equal(stored.get("https://exemplo.test/app/index.html"), "HTML antigo");
  assert.equal(stored.has("https://exemplo.test/app/"), false, "a navegação não ganha uma segunda cópia do HTML");
});

test("sw.js: com todos os arquivos, o HTML novo entra no cache", async () => {
  const stored = await navigateWithSw("");
  assert.match(stored.get("https://exemplo.test/app/index.html"), /src\/b\.js\?v=1/);
});

/* O porteiro do index.html: com um script local faltando, só o aviso; script externo (fontes, mapas) não conta. */
function runGate(hash, errorEvent) {
  const gate = indexHtml.match(/<script>\s*(\/\* Integridade da carga:[\s\S]*?)<\/script>/);
  assert.ok(gate && gate.index < indexHtml.indexOf('<link rel="stylesheet" href="styles/'), "o porteiro vem antes de qualquer arquivo do app");
  const root = { innerHTML: "" };
  const listeners = {};
  const window = { location: { hash }, addEventListener(name, fn) { listeners[name] = fn; } };
  vm.runInNewContext(gate[1], { window, document: { readyState: "complete", documentElement: { classList: { add() {} } }, getElementById: () => root, addEventListener() {} } });
  listeners.error(Object.assign({ target: window }, errorEvent));
  return { root, window };
}

test("porteiro: script local faltando mostra o aviso da mesa e marca a carga como incompleta", () => {
  const { root, window } = runGate("#/mesa/lanchonete-do-trevo-demo/7", { target: { tagName: "SCRIPT", src: "https://x.test/prototype/src/screen_business_page.js?v=1" } });
  assert.equal(window.vitrineLoadFailed, true);
  assert.match(root.innerHTML, /Não deu para abrir o pedido da mesa agora\.<br>Chame o garçom ou peça no balcão\./);
  assert.doesNotMatch(root.innerHTML, /data-|wa\.me|Pedir|Sacola/);
});

test("porteiro: arquivo de fora do app não derruba a tela", () => {
  const { root, window } = runGate("#/", { target: { tagName: "LINK", rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Inter" } });
  assert.equal(window.vitrineLoadFailed, undefined);
  assert.equal(root.innerHTML, "");
});

test("roteador: carga incompleta não monta tela nenhuma por cima do aviso", () => {
  const router = fs.readFileSync(path.join(__dirname, "..", "src", "app_router.js"), "utf8");
  assert.equal((router.match(/if \(window\.vitrineLoadFailed\) \{ return; \}/g) || []).length, 2);
});
