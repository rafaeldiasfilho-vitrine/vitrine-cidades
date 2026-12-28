"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { computeAssetIntegrity, listLocalAssetPaths } = require("../tools/asset_version_logic.js");

const swSource = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
const indexHtml = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("sw.js: instalação atômica guarda index.html e todos os CSS/JS locais antes de assumir", () => {
  const sandbox = { self: { registration: { scope: "https://exemplo.test/app/" }, addEventListener() {}, skipWaiting() {} }, URL, caches: {}, fetch() {} };
  vm.createContext(sandbox);
  vm.runInContext(swSource.slice(swSource.indexOf("function listCoreAssets"), swSource.indexOf('self.addEventListener("install"')), sandbox);
  const urls = sandbox.listCoreAssets(indexHtml).map((asset) => asset.url);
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
  const response = (body) => new Response(body);
  const cache = { match: async (url) => stored.has(url) ? response(stored.get(url)) : undefined, put: async (url, value) => { stored.set(typeof url === "string" ? url : url.url, await value.text()); } };
  const hash = computeAssetIntegrity("js");
  const html = '<script src="src/a.js?v=1" data-integrity="' + hash + '"></script><script src="src/b.js?v=1" data-integrity="' + hash + '"></script>';
  const sandbox = {
    self: { registration: { scope }, location: { origin: "https://exemplo.test" }, addEventListener(name, fn) { handlers[name] = fn; }, skipWaiting() {} },
    URL, Response, crypto: require("node:crypto").webcrypto, btoa, caches: { open: async () => cache, match: cache.match },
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

/* Endereço com ?v= é uma versão: se a hospedagem já trocou os bytes, uma leitura tardia da versão velha não pode
   escrever o arquivo novo por cima do guardado (offline sairia HTML velho com JS novo). */
async function lateReadWithSw(url) {
  const scope = "https://exemplo.test/app/";
  const stored = new Map([[scope + url, "antigo"]]);
  const handlers = {};
  const response = (body) => ({ ok: true, status: 200, clone() { return response(body); }, text: async () => body });
  const keyOf = (request) => typeof request === "string" ? request : request.url;
  const cache = { match: async (request) => stored.get(keyOf(request)), put: async (request, value) => { stored.set(keyOf(request), await value.text()); } };
  const sandbox = { self: { registration: { scope }, location: { origin: "https://exemplo.test" }, addEventListener(name, fn) { handlers[name] = fn; }, skipWaiting() {} },
    URL, Response: { error: () => "erro" }, caches: { open: async () => cache, match: cache.match }, fetch: async () => response("novo") };
  vm.runInNewContext(swSource, sandbox);
  const pending = [];
  handlers.fetch({ request: { method: "GET", mode: "no-cors", url: scope + url }, respondWith(p) { pending.push(p); }, waitUntil(p) { pending.push(p); } });
  await Promise.all(pending);
  await new Promise((resolve) => setImmediate(resolve));
  return stored.get(scope + url);
}

test("sw.js: leitura tardia não regrava um arquivo versionado já guardado", async () => {
  assert.equal(await lateReadWithSw("src/a.js?v=1"), "antigo");
});

test("sw.js: arquivo sem ?v= continua sendo atualizado no cache", async () => {
  assert.equal(await lateReadWithSw("assets/icon.svg"), "novo");
});

/* Sem sinal, outra página (cadastro.html) que não está guardada não pode virar a Home no endereço dela. */
async function offlineNavigationWithSw(url, saved) {
  const scope = "https://exemplo.test/app/";
  const stored = new Map(Object.entries(saved).map(([key, value]) => [scope + key, value]));
  const handlers = {};
  const match = async (request, options) => {
    const wanted = new URL(typeof request === "string" ? request : request.url, scope);
    for (const [key, value] of stored) { const have = new URL(key); if (have.pathname === wanted.pathname && ((options && options.ignoreSearch) || have.search === wanted.search)) { return value; } }
    return undefined;
  };
  function FakeResponse(body, init) { this.body = body; this.status = init.status; this.headers = init.headers; }
  FakeResponse.error = () => "erro";
  const sandbox = { self: { registration: { scope }, location: { origin: "https://exemplo.test" }, addEventListener(name, fn) { handlers[name] = fn; }, skipWaiting() {} },
    URL, Response: FakeResponse, caches: { open: async () => ({ match, put: async () => {} }), match }, fetch: async () => { throw new Error("sem rede"); } };
  vm.runInNewContext(swSource, sandbox);
  let answer;
  handlers.fetch({ request: { method: "GET", mode: "navigate", url: scope + url }, respondWith(p) { answer = p; }, waitUntil() {} });
  return answer;
}

test("sw.js: cadastro.html não guardado, sem sinal, avisa e oferece tentar de novo (não mostra a Home)", async () => {
  const answer = await offlineNavigationWithSw("cadastro.html?servidor=1", { "index.html": "HOME" });
  assert.notEqual(answer, "HOME");
  assert.equal(answer.status, 503);
  assert.match(answer.body, /Sem conexão/);
  assert.match(answer.body, /Tentar de novo/);
});

test("sw.js: cadastro.html já guardado abre sem sinal, mesmo com outra query", async () => {
  assert.equal(await offlineNavigationWithSw("cadastro.html?servidor=1", { "index.html": "HOME", "cadastro.html": "CADASTRO" }), "CADASTRO");
});

/* Repassado direto do cache, o Chromium às vezes cancelava scripts e a primeira tela não abria (o navegador em si fica no
   ensaio served_artifact_flow.js; aqui vale o que o worker entrega). */
test("sw.js: CSS/JS guardado sai lido por inteiro, com os mesmos bytes e cabeçalhos", async () => {
  const sandbox = { self: { addEventListener() {} }, URL, Response };
  vm.runInNewContext(swSource, sandbox);
  const saved = new Response("window.a = 1;", { status: 200, headers: { "content-type": "text/javascript" } });
  const served = await sandbox.wholeBody(saved);
  assert.notEqual(served, saved);
  assert.equal(saved.bodyUsed, true, "o corpo guardado já foi lido quando a resposta sai; repassar em fluxo não vale");
  assert.equal(await served.text(), "window.a = 1;");
  assert.equal(served.headers.get("content-type"), "text/javascript");
  assert.equal(await sandbox.wholeBody(Response.error()).then((response) => response.type), "error");
  assert.match(swSource, /\}\)\.then\(wholeBody\)\.catch\(/, "o ramo dos arquivos do app passa por wholeBody");
});
