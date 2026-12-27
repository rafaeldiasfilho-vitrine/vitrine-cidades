"use strict";
/* O endereço de contato não fica no repositório: entra na hora de montar a versão que vai ao ar. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const read = (file, base = root) => fs.readFileSync(path.join(base, file), "utf8");
const FIXTURE = "privacidade@exemplo.invalid";

function privacyText(config, profile) {
  const context = { escapeHtmlText: (text) => String(text).replace(/</g, "&lt;").replace(/"/g, "&quot;"), isServerMode: () => profile === "server", readAppProfile: () => profile };
  if (config) { context.VITRINE_CONTACT = config; }
  vm.runInNewContext(read("src/screen_privacy.js"), context);
  return context.buildPrivacyTextHtml();
}

test("nenhum e-mail pessoal literal em src, data, testes, ferramentas e documentos", () => {
  ["src", "data", "tests", "tools", "docs"].forEach((folder) => {
    fs.readdirSync(path.join(root, folder)).filter((file) => /\.(js|md|json|html)$/.test(file)).forEach((file) => {
      assert.doesNotMatch(read(folder + "/" + file), /[a-z0-9._%+-]+@(gmail|hotmail|outlook|yahoo|icloud)\.[a-z.]+/i, folder + "/" + file);
    });
  });
});

test("o repositório vai com o canal vazio, e a tela diz que ele não está configurado", () => {
  assert.match(read("data/release_contact_config.js"), /privacyEmail: ""/);
  const html = privacyText({ privacyEmail: "" }, "buyer");
  assert.match(html, /ainda não está configurado nesta versão/);
  assert.doesNotMatch(html, /mailto:/);
  assert.match(privacyText(null, "buyer"), /ainda não está configurado/);
});

test("com canal configurado aparece um link de e-mail, dito como temporário; valor estranho é recusado", () => {
  const html = privacyText({ privacyEmail: FIXTURE }, "buyer");
  assert.match(html, new RegExp('<a href="mailto:' + FIXTURE + '">' + FIXTURE + "</a>"));
  assert.match(html, /temporário/);
  assert.doesNotMatch(privacyText({ privacyEmail: 'a@b.co"><script>' }, "buyer"), /mailto:/);
});

test("modo servidor: diz o que vai ao banco e à loja, que apagar o aparelho não apaga o banco, e não promete prazo", () => {
  const html = privacyText({ privacyEmail: FIXTURE }, "server");
  assert.match(html, /banco de teste/);
  assert.match(html, /não apaga o que já está no banco/);
  assert.match(html, /só uma preferência/);
  assert.match(html, /prazo para apagar ainda não foi definido/);
  assert.match(html, /endereço de internet \(IP\)/);
  assert.doesNotMatch(html, /não tem servidor próprio|LGPD/);
});

test("demonstração: não fala em banco; o gestor só é citado onde existe", () => {
  const buyer = privacyText({ privacyEmail: "" }, "buyer");
  assert.match(buyer, /não tem servidor próprio/);
  assert.doesNotMatch(buyer, /banco de teste|gestor da cidade/);
  assert.match(privacyText({ privacyEmail: "" }, "presentation"), /gestor da cidade/);
});

test("manifest e prévia do link não prometem pedido por WhatsApp para todo ramo", () => {
  assert.doesNotMatch(JSON.parse(read("manifest.webmanifest")).description, /pedido pelo WhatsApp/);
  const preview = JSON.parse(read("link_preview_config.json"));
  assert.doesNotMatch(preview.description, /pedido pelo WhatsApp/);
});

test("a montagem de release põe o canal só na cópia, carimba de novo e recusa endereço inválido", () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-release-"));
  const run = (email) => execFileSync(process.execPath, [path.join(root, "tools/release_contact.js"), "--saida", path.join(out, "app")],
    { env: Object.assign({}, process.env, { VITRINE_CONTACT_EMAIL: email }), stdio: "pipe" });
  assert.throws(() => run("sem-arroba"));
  assert.throws(() => run(""));
  run(FIXTURE);
  assert.match(read("data/release_contact_config.js", path.join(out, "app")), new RegExp(FIXTURE));
  assert.match(read("index.html", path.join(out, "app")), /data\/release_contact_config\.js\?v=[0-9a-f]+/);
  assert.match(read("data/release_contact_config.js"), /privacyEmail: ""/);
  fs.rmSync(out, { recursive: true, force: true });
});
