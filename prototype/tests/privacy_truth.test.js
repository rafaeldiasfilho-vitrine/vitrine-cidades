"use strict";
/* A tela de privacidade só pode afirmar o que o app cumpre (revisão com skills, 23/12). */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const P = require("../src/privacy_data_logic.js");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
function storageWith(initial) {
  const data = Object.assign({}, initial);
  return { data, getItem: (key) => (key in data ? data[key] : null), removeItem: (key) => { delete data[key]; },
    key: (index) => Object.keys(data)[index], get length() { return Object.keys(data).length; } };
}

test("só pedidos de mesa guardados: a tela não diz que não há dado, e apagar o grupo resolve", () => {
  const local = storageWith({ "vitrine-demo-table-orders-v1": '{"orders":[],"calls":[{"tableNumber":7}]}' });
  assert.equal(P.summarizeDeviceData(local, storageWith({})).hasAnyData, true);
  P.eraseDeviceData(local, storageWith({}), "orders");
  assert.equal(P.summarizeDeviceData(local, storageWith({})).hasAnyData, false);
});

test("login pendente (telefone na aba) aparece e é apagado pelo grupo e por apagar tudo", () => {
  ["merchant", "all"].forEach((groupKey) => {
    const session = storageWith({ vitrine_demo_login_pending_v1: '{"phoneDigits":"14999990000"}' });
    assert.equal(P.summarizeDeviceData(storageWith({}), session).hasAnyData, true);
    P.eraseDeviceData(storageWith({}), session, groupKey);
    assert.deepEqual(session.data, {});
  });
});

test("estrutura vazia que o próprio app grava não conta como dado", () => {
  const local = storageWith({ "vitrine-demo-table-orders-v1": '{"orders":[],"calls":[]}' });
  assert.equal(P.summarizeDeviceData(local, storageWith({})).hasAnyData, false);
});

test("toda chave de armazenamento usada em src/ está num grupo da privacidade", () => {
  const listed = new Set(P.DEVICE_DATA_SESSION_KEYS);
  P.DEVICE_DATA_GROUPS.forEach((group) => group.keys.concat(group.sessionKeys || []).forEach((key) => listed.add(key)));
  const missing = [];
  fs.readdirSync(path.join(root, "src")).forEach((file) => {
    (read("src/" + file).match(/["']vitrine[-_]demo[-_][a-z0-9_-]+v\d+["']/g) || []).forEach((quoted) => {
      const key = quoted.slice(1, -1);
      if (!listed.has(key)) { missing.push(file + ": " + key); }
    });
  });
  assert.deepEqual(missing, []);
});

test("prazo de 90 dias só é prometido para o que expira; o resto fica até apagar", () => {
  const detail = P.DEVICE_DATA_GROUPS.find((group) => group.groupKey === "merchant").detail;
  assert.match(detail, /Cadastro de loja, pedidos de assumir perfil e decisões do gestor somem em 90 dias/);
  assert.match(detail, /Cardápio.*ficam até você apagar/);
});

test("nenhuma fonte ou folha de estilo vem de outro servidor, e as fontes locais existem", () => {
  assert.doesNotMatch(read("index.html"), /fonts\.(googleapis|gstatic)\.com/);
  const css = read("styles/styles_fonts.css");
  const files = (css.match(/url\("[^"]+"\)/g) || []).map((entry) => entry.slice(5, -2));
  assert.ok(files.length >= 9);
  files.forEach((file) => { assert.doesNotMatch(file, /^https?:/); assert.ok(fs.existsSync(path.join(root, "styles", file)), file); });
  ["Bricolage Grotesque", "Inter", "Anton", "DM Serif Display", "Fraunces", "Fredoka", "Outfit", "Pacifico", "Shippori Mincho"]
    .forEach((family) => assert.ok(css.includes('font-family: "' + family + '"'), family));
});

test("texto de privacidade: sem 'nada sai do aparelho', com o que sai e com o contato pendente declarado", () => {
  const screen = read("src/screen_privacy.js");
  assert.doesNotMatch(screen, /nada sai do seu aparelho/);
  assert.match(screen, /endereço de internet \(IP\)/);
  assert.match(screen, /RD Engenharia/);
  assert.match(screen, /ainda a definir/);
  assert.match(screen, /Responsável pelos dados: Rafael\./);
});

test("RD: nenhum nome ou texto de avaliador do Google no app; nota e link continuam", () => {
  const data = require("../data/demo_service_businesses_data.js");
  const G = require("../src/store_google_reviews_logic.js");
  const shop = data.DEMO_SERVICE_BUSINESSES.find((business) => business.businessSlug === "rd-engenharia");
  const result = G.buildStoreGoogleReviews(shop);
  assert.deepEqual(result.reviews, []);
  assert.equal(result.ratingText, "5,0 no Google · 9 avaliações");
  assert.match(result.linkUrl, /google\.com\/maps/);
});
