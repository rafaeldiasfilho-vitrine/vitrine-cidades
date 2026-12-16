"use strict";
const test = require("node:test");
const assert = require("node:assert");
const homeMode = require("../src/home_mode_logic.js");

const shops = [
  { businessSlug: "a", deliveryAvailable: true, pickupAvailable: true },
  { businessSlug: "b", deliveryAvailable: false, pickupAvailable: true },
  { businessSlug: "c" } /* service shop: no answer, stays in both */
];

test("home mode: entrega hides shops that do not deliver, retirada hides shops with no pickup", () => {
  assert.deepStrictEqual(homeMode.filterBusinessesByReceiveMode(shops, "entrega").map((s) => s.businessSlug), ["a", "c"]);
  assert.deepStrictEqual(homeMode.filterBusinessesByReceiveMode(shops, "retirada").map((s) => s.businessSlug), ["a", "b", "c"]);
  assert.strictEqual(homeMode.normalizeHomeReceiveMode("qualquer"), "entrega");
});

test("home mode: initials skip short words", () => {
  assert.strictEqual(homeMode.buildBusinessInitials("Lanchonete do Trevo"), "LT");
  assert.strictEqual(homeMode.buildBusinessInitials("Doces da Dona Cida"), "DC");
  assert.strictEqual(homeMode.buildBusinessInitials(""), "?");
});
