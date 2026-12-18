"use strict";
/* Cartões na wallet (#/cartoes): lógica pura e ligação da tela. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const W = require("../src/wallet_cards_logic.js");

const read = (relativePath) => fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8").replace(/\?v=[0-9a-f]+"/g, '"');

test("stamp list: done first, last one is the prize, never out of range", () => {
  const stamps = W.buildStampList(7, 10);
  assert.equal(stamps.length, 10);
  assert.equal(stamps.filter((stamp) => stamp.state === "done").length, 7);
  assert.equal(stamps[9].state, "prize");
  assert.equal(stamps[7].state, "empty");
  assert.equal(W.buildStampList(99, 10).filter((stamp) => stamp.state === "done").length, 10);
  assert.equal(W.buildStampList(-3, 10).filter((stamp) => stamp.state === "done").length, 0);
  assert.equal(W.buildStampList("x", 0).length, 10, "total inválido volta para 10");
});

test("coupon end label is the next Sunday (today if Sunday), dd/mm", () => {
  assert.equal(W.buildCouponEndLabel(new Date(2026, 11, 17, 10)), "20/12");
  assert.equal(W.buildCouponEndLabel(new Date(2026, 11, 20, 23)), "20/12");
  assert.equal(W.buildCouponEndLabel(new Date(2026, 11, 28, 9)), "03/01");
  assert.match(W.buildCouponEndLabel(undefined), /^\d\d\/\d\d$/);
});

test("five cards, each complete, with demo-only data", () => {
  const cards = W.buildWalletCards(new Date(2026, 11, 17));
  assert.deepEqual(cards.map((card) => card.cardId), ["fidelidade", "cupom", "favorita", "pedido", "morador"]);
  cards.forEach((card) => {
    ["cardTitle", "cardPurpose", "storeName", "headerLabel", "headerValue", "heading", "colorClass"].forEach((field) => assert.ok(card[field], card.cardId + " " + field));
    assert.ok(!/\d{4,5}-\d{4}/.test(JSON.stringify(card)) || /90000-0000/.test(JSON.stringify(card)), "telefone só fictício");
  });
  assert.equal(cards[0].stamps.length, 10);
  assert.equal(cards[3].steps.filter((step) => step.state === "now").length, 1);
  assert.equal(cards[4].perks.length, 4);
  assert.equal(cards.filter((card) => card.qrText).length, 4, "pedido em andamento não leva QR");
});

test("find card and style normalization", () => {
  const cards = W.buildWalletCards(new Date(2026, 11, 17));
  assert.equal(W.findWalletCard(cards, "cupom").code, "SUCCESS_WALLET_CARD_FOUND");
  assert.equal(W.findWalletCard(cards, "nada").code, "ERROR_WALLET_CARD_NOT_FOUND");
  assert.equal(W.findWalletCard(null, "cupom").code, "ERROR_WALLET_CARD_NOT_FOUND");
  assert.equal(W.normalizeWalletStyle("google"), "google");
  assert.equal(W.normalizeWalletStyle("outra"), "apple");
});

test("wiring: route, files in index, entry links, page title and patrol scene", () => {
  assert.match(read("src/app_router.js"), /routeName === "cartoes"[^\n]*renderWalletCardsScreen/);
  const index = read("index.html");
  ["wallet_cards_logic", "screen_wallet_cards", "styles_wallet_cards"].forEach((name) => assert.ok(index.includes(name), name));
  assert.ok(index.indexOf("qr_code_matrix_logic") < index.indexOf("screen_wallet_cards"), "QR antes da tela");
  assert.match(index, /href="#\/cartoes"/);
  assert.match(read("src/screen_home.js"), /href="#\/cartoes"/);
  assert.match(read("src/page_meta_logic.js"), /cartoes: "Cartões na wallet"/);
  assert.ok(read("tools/screen_patrol_logic.js").includes('"cartoes-wallet"'));
});

test("screen escapes text, uses the real QR encoder and keeps 44 px toggle buttons", () => {
  const screen = read("src/screen_wallet_cards.js");
  assert.match(screen, /buildQrCodeSvg\(encodeQrCodeMatrix\(/);
  assert.match(screen, /escapeHtmlText\(card\.heading\)/);
  assert.match(read("styles/styles_wallet_cards.css"), /\.wallet-style-button \{ min-height: 44px/);
});
