"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createHash } = require("node:crypto");
const folder = path.join(__dirname, "..");
const swSource = fs.readFileSync(path.join(folder, "sw.js"), "utf8");
const scope = "https://exemplo.test/prototype/";
const sri = (bytes) => "sha256-" + createHash("sha256").update(bytes).digest("base64");
function fixture(version) {
  const files = {
    "src/a.js": "window.fakeRelease=" + JSON.stringify(version) + ";",
    "styles/a.css": "body{--fake-release:" + version + "}"
  };
  const asset = (name) => name + "?v=" + version;
  const html = '<link rel="stylesheet" href="' + asset("styles/a.css") + '" data-integrity="' + sri(files["styles/a.css"]) +
    '"><script src="' + asset("src/a.js") + '" data-integrity="' + sri(files["src/a.js"]) + '"></script>';
  return { files, html, asset, cadastro: html + "<!-- cadastro " + version + " -->" };
}
const A = fixture("aaaa"), B = fixture("bbbb");
function syntheticHost() {
  const buckets = new Map();
  function bucket(name) {
    if (!buckets.has(name)) { buckets.set(name, new Map()); }
    const stored = buckets.get(name);
    const key = (item) => typeof item === "string" ? item : item.url;
    return {
      async match(item, options) {
        const wanted = new URL(key(item), scope);
        for (const [url, value] of stored) {
          const actual = new URL(url, scope);
          if (wanted.pathname === actual.pathname && wanted.origin === actual.origin && ((options && options.ignoreSearch) || wanted.search === actual.search)) { return value.clone(); }
        }
      },
      async put(item, value) { stored.set(key(item), value.clone()); }
    };
  }
  const state = { page: A, bytes: A, offline: false, afterPage: null, skipped: false };
  const handlers = {};
  const caches = { open: async (name) => bucket(name), keys: async () => Array.from(buckets.keys()), delete: async (name) => buckets.delete(name),
    async match(item, options) { for (const name of buckets.keys()) { const r = await bucket(name).match(item, options); if (r) return r; } } };
  const sandbox = {
    self: { registration: { scope }, location: { origin: "https://exemplo.test" }, addEventListener(name, fn) { handlers[name] = fn; },
      async skipWaiting() { state.skipped = true; }, clients: { async claim() {} } },
    URL, Response, crypto: require("node:crypto").webcrypto, btoa, caches,
    async fetch(request) {
      if (state.offline) { throw new Error("rede indisponível"); }
      const pathname = new URL(typeof request === "string" ? request : request.url).pathname.slice("/prototype/".length);
      if (pathname === "" || pathname === "index.html" || pathname === "cadastro.html") {
        const body = pathname === "cadastro.html" ? state.page.cadastro : state.page.html;
        if (state.afterPage) { state.bytes = state.afterPage; }
        return new Response(body);
      }
      if (!Object.hasOwn(state.bytes.files, pathname)) { return new Response("404", { status: 404 }); }
      /* Realistic static host: ignores ?v=, answers current bytes. */
      return new Response(state.bytes.files[pathname]);
    }
  };
  vm.runInNewContext(swSource, sandbox);
  async function install() {
    const pending = [];
    handlers.install({ waitUntil(p) { pending.push(p); } });
    return Promise.all(pending);
  }
  async function visit(name, mode, integrity = "") {
    let response;
    const pending = [];
    handlers.fetch({ request: { method: "GET", mode, url: scope + name, integrity },
      respondWith(p) { response = p; }, waitUntil(p) { pending.push(p); } });
    const r = await response;
    await Promise.all(pending);
    await new Promise((resolve) => setImmediate(resolve));
    return { status: r.status, text: await r.text() };
  }
  return { state, buckets, bucket, install, visit };
}

test("HTML atual: cada CSS/JS em index e cadastro carrega SRI dos bytes reais antes de SW", () => {
  for (const fileName of ["index.html", "cadastro.html"]) {
    const html = fs.readFileSync(path.join(folder, fileName), "utf8");
    const tags = Array.from(html.matchAll(/<(?:link|script)\b[^>]*?(?:src|href)="((?:src|data|styles)\/[^"?#]+\.(?:css|js))(?:\?[^"]*)?"[^>]*>/g));
    assert.ok(tags.length >= (fileName === "index.html" ? 100 : 9));
    for (const [tag, filePath] of tags) {
      assert.ok(tag.includes('data-integrity="' + sri(fs.readFileSync(path.join(folder, filePath))) + '"'), fileName + " " + filePath);
      assert.match(tag, /\?v=[0-9a-f]+"/);
    }
  }
});
test("instalação fria: host troca para B entre HTML A e arquivos; não instala nem promove A misturado", async () => {
  const host = syntheticHost();
  const old = host.bucket("vitrine-offline-v2");
  await old.put(scope + "index.html", new Response("cache antigo"));
  host.state.afterPage = B;
  await assert.rejects(host.install(), /Integridade incorreta/);
  assert.equal(host.state.skipped, false, "não assume cliente");
  assert.equal(await host.bucket("vitrine-offline-v3").match(scope + "index.html"), undefined);
  assert.equal(await host.bucket("vitrine-offline-v3").match(scope + A.asset("src/a.js")), undefined);
  assert.equal(await (await old.match(scope + "index.html")).text(), "cache antigo");
});
test("online sem cache íntegro: A HTML com B arquivos retorna aviso 503 e não guarda HTML", async () => {
  const host = syntheticHost();
  host.state.bytes = B;
  const r = await host.visit("", "navigate");
  assert.equal(r.status, 503);
  assert.match(r.text, /Atualização incompleta/);
  assert.equal(await host.bucket("vitrine-offline-v3").match(scope + "index.html"), undefined);
  const late = await host.visit(A.asset("src/a.js"), "no-cors", sri(A.files["src/a.js"]));
  assert.equal(late.status, 0, "não entrega B com integridade de A");
});
test("cache quente A: requisição tardia A com host B recebe bytes A, não B", async () => {
  const host = syntheticHost();
  await host.install();
  assert.equal(host.state.skipped, true);
  host.state.bytes = B;
  const withSri = await host.visit(A.asset("src/a.js"), "no-cors", sri(A.files["src/a.js"]));
  assert.equal(withSri.text, A.files["src/a.js"]);
  const noSri = await host.visit(A.asset("src/a.js"), "no-cors");
  assert.equal(noSri.text, A.files["src/a.js"]);
  const saved = await host.bucket("vitrine-offline-v3").match(scope + A.asset("src/a.js"));
  assert.equal(await saved.text(), A.files["src/a.js"]);
  const cold = await host.visit("src/a.js?v=9999", "no-cors");
  assert.equal(cold.status, 0, "versão sem SRI e não guardada falha fechada");
});
test("B íntegro atualiza, offline B, rollback íntegro A e rollback pré-SRI bloqueado", async () => {
  const host = syntheticHost();
  await host.install();
  host.state.page = B; host.state.bytes = B;
  assert.equal((await host.visit("", "navigate")).text, B.html);
  host.state.offline = true;
  assert.equal((await host.visit("", "navigate")).text, B.html);
  assert.equal((await host.visit(B.asset("src/a.js"), "no-cors", sri(B.files["src/a.js"]))).text, B.files["src/a.js"]);
  host.state.offline = false; host.state.page = A; host.state.bytes = A;
  assert.equal((await host.visit("", "navigate")).text, A.html);
  host.state.page = { ...A, html: A.html.replace(/ data-integrity="[^"]+"/g, "") };
  assert.equal((await host.visit("", "navigate")).status, 503);
  host.state.offline = true;
  assert.equal((await host.visit("", "navigate")).text, A.html, "HTML não verificado não substitui A");
});
test("cadastro: não mistura arquivos; arquivo canônico guarda só página completa e preserva o endereço de convite", async () => {
  const host = syntheticHost();
  const name = "cadastro.html?servidor=1";
  host.state.bytes = B;
  assert.equal((await host.visit(name, "navigate")).status, 503);
  host.state.offline = true;
  const offline = await host.visit(name, "navigate");
  assert.equal(offline.status, 503);
  assert.match(offline.text, /Sem conexão/);
  host.state.offline = false; host.state.bytes = A;
  assert.equal((await host.visit(name, "navigate")).text, A.cadastro);
  host.state.offline = true;
  assert.equal((await host.visit("cadastro.html?apresentacao=1", "navigate")).text, A.cadastro);
  assert.notEqual((await host.visit("", "navigate")).text, A.cadastro);
});
test("cadastro: listener de erro vem antes das dependências e gate antes da leitura/entrada", () => {
  const html = fs.readFileSync(path.join(folder, "cadastro.html"), "utf8");
  const gate = html.match(/<script>\s*(\/\* O cadastro também[\s\S]*?)<\/script>/);
  assert.ok(gate && gate.index < html.indexOf('<script src='));
  const listeners = {}, root = { innerHTML: "" };
  const window = { addEventListener(name, fn) { listeners[name] = fn; } };
  vm.runInNewContext(gate[1], { window, document: { querySelector: () => root } });
  listeners.error({ target: { tagName: "SCRIPT", src: scope + "src/signup_server.js" } });
  assert.equal(window.vitrineSignupLoadFailed, true);
  assert.match(root.innerHTML, /Não deu para abrir o cadastro/);
  assert.match(html, /if \(window\.vitrineSignupLoadFailed\) \{ throw new Error\("Carga incompleta do cadastro"\); \}\s*const \$/);
});

test("file://: nenhuma página usa o atributo integrity, que o navegador bloqueia em arquivo local", () => {
  for (const fileName of ["index.html", "cadastro.html"]) {
    assert.doesNotMatch(fs.readFileSync(path.join(folder, fileName), "utf8"), /<(?:script|link)\b[^>]*\sintegrity=/);
  }
});
