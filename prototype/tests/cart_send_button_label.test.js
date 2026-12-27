"use strict";
var test = require("node:test");
var assert = require("node:assert");
var fs = require("node:fs");
var path = require("node:path");
var vm = require("node:vm");

function labelFor(codes) {
  var screen = vm.createContext({ window: { addEventListener: function () {} }, document: { addEventListener: function () {} }, createCheckoutDraftFromDevice: function () { return {}; } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/screen_cart_checkout.js"), "utf8"), screen);
  screen.countOpenCartStores = function () { return 0; };
  screen.readOrderAcceptance = function (business) { return { code: business.code }; };
  return screen.buildSendButtonLabel(codes.map(function (code) { return { business: { code: code } }; }));
}

test("loja não conferida não vira fechada no botão da sacola", function () {
  assert.strictEqual(labelFor(["ERROR_OPERATION_UNCHECKED"]), "Não deu para conferir a loja");
  assert.strictEqual(labelFor(["ERROR_BUSINESS_CLOSED", "ERROR_OPERATION_UNCHECKED"]), "Não deu para conferir a loja");
  assert.strictEqual(labelFor(["ERROR_BUSINESS_CLOSED"]), "Lojas fechadas agora");
  assert.strictEqual(labelFor(["ERROR_OPERATION_UNCHECKED", "ERROR_PRODUCT_SOLD_OUT"]), "Revise os itens indisponíveis");
});
