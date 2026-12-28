"use strict";
/* Minhas lojas e Privacidade e meus dados (mapa de telas, pacote 3a, 14/12). */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const S = require("../src/saved_stores_logic.js");
const P = require("../src/privacy_data_logic.js");

function fakeStorage(initial) {
  const map = new Map(Object.entries(initial || {}));
  return { get length() { return map.size; }, key: (index) => Array.from(map.keys())[index] ?? null, getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => { map.delete(key); }, has: (key) => map.has(key) };
}
const SHOPS = [{ businessSlug: "a", businessName: "A" }, { businessSlug: "b", businessName: "B" }, { businessSlug: "c", businessName: "C" }];

test("saving toggles a shop, keeps order and never duplicates", () => {
  const first = S.toggleSavedStore([], "a");
  assert.equal(first.code, "SUCCESS_STORE_SAVED");
  assert.deepEqual(S.toggleSavedStore(first.slugs, "b").slugs, ["a", "b"]);
  assert.equal(S.toggleSavedStore(["a", "b"], "a").code, "SUCCESS_STORE_UNSAVED");
  assert.deepEqual(S.toggleSavedStore(["a", "b"], "a").slugs, ["b"]);
  assert.deepEqual(S.cleanSavedSlugs(["a", "a", "", 5, null, "b"]), ["a", "b"]);
  assert.equal(S.isStoreSaved(["a"], "a"), true);
});

test("saving fails clearly without an address or past the limit of 30", () => {
  assert.equal(S.toggleSavedStore([], "").code, "ERROR_SAVED_STORE_SLUG_MISSING");
  assert.equal(S.toggleSavedStore([], null).code, "ERROR_SAVED_STORE_SLUG_MISSING");
  const full = Array.from({ length: S.SAVED_STORES_LIMIT }, (_, index) => "s" + index);
  assert.equal(S.toggleSavedStore(full, "novo").code, "ERROR_SAVED_STORES_LIMIT_REACHED");
  assert.equal(S.toggleSavedStore(full, "s3").code, "SUCCESS_STORE_UNSAVED");
});

test("my stores: newest saved first, with the latest order of each, and a shop that left the vitrine is skipped", () => {
  const orders = [{ businessSlug: "a", orderCode: "OLD", placedAtMs: 1 }, { businessSlug: "a", orderCode: "NEW", placedAtMs: 9 }, { businessSlug: "b", orderCode: "BB", placedAtMs: 5 }];
  const view = S.buildMyStoresView(["a", "gone", "b"], SHOPS, orders);
  assert.deepEqual(view.map((row) => [row.business.businessSlug, row.lastOrderCode]), [["b", "BB"], ["a", "NEW"]]);
  assert.equal(S.buildMyStoresView(["c"], SHOPS, [])[0].lastOrderCode, "");
  assert.deepEqual(S.buildMyStoresView(null, null, null), []);
});

test("shops ordered from but not saved are offered once", () => {
  const orders = [{ businessSlug: "a" }, { businessSlug: "a" }, { businessSlug: "b" }, { businessSlug: "ghost" }];
  assert.deepEqual(S.listOrderedUnsavedStores(["b"], SHOPS, orders), ["a"]);
});

test("privacy summary says what is stored and ignores empty values", () => {
  const local = fakeStorage({ "vitrine-demo-saved-stores-v1": '["a"]', "vitrine_demo_cart_v1": "[]", "vitrine-demo-store-signups-v1": "{}" });
  const summary = P.summarizeDeviceData(local, fakeStorage());
  const byKey = Object.fromEntries(summary.groups.map((group) => [group.groupKey, group.hasData]));
  assert.equal(byKey.stores, true);
  assert.equal(byKey.bag, false);
  assert.equal(byKey.merchant, true);
  assert.equal(byKey.testNumber, false);
  assert.equal(summary.hasAnyData, true);
  assert.equal(P.summarizeDeviceData(fakeStorage(), fakeStorage()).hasAnyData, false);
  assert.equal(P.summarizeDeviceData(null, null).hasAnyData, false);
});

test("erasing one group removes only its keys", () => {
  const local = fakeStorage({ "vitrine-demo-saved-stores-v1": "[]x", "vitrine_demo_cart_v1": "x" });
  const result = P.eraseDeviceData(local, fakeStorage(), "stores");
  assert.equal(result.code, "SUCCESS_DATA_ERASED");
  assert.equal(result.removedCount, 1);
  assert.equal(local.has("vitrine-demo-saved-stores-v1"), false);
  assert.equal(local.has("vitrine_demo_cart_v1"), true);
  assert.equal(P.eraseDeviceData(local, fakeStorage(), "nope").code, "ERROR_DATA_GROUP_UNKNOWN");
});

test("erasing everything also takes keys no group knows, the test number, and never touches other sites' data", () => {
  const local = fakeStorage({ "vitrine-demo-future-thing-v9": "x", "vitrine-demo-app-orders-v2": "x", "vitrine_demo_cart_v1": "x", "outro-app": "keep", "tema": "dark" });
  const session = fakeStorage({ "vitrine_demo_whatsapp_number_v1": "5517", "outra": "keep" });
  const result = P.eraseDeviceData(local, session, "all");
  assert.equal(result.removedCount, 4);
  assert.equal(local.has("outro-app"), true);
  assert.equal(local.has("tema"), true);
  assert.equal(session.has("outra"), true);
  assert.equal(session.has("vitrine_demo_whatsapp_number_v1"), false);
  assert.equal(P.isDeviceDataKey("vitrine-demo-x"), true);
  assert.equal(P.isDeviceDataKey("tema"), false);
});

test("a locked storage does not crash the erase", () => {
  const locked = { length: 1, key: () => "vitrine-demo-a", getItem: () => "x", removeItem: () => { throw new Error("locked"); } };
  assert.equal(P.eraseDeviceData(locked, fakeStorage(), "all").code, "ERROR_DATA_NOT_ERASED"); /* não quebra, e não diz que apagou */
});

test("the screens are wired: routes, scripts, save button, home links, signup terms link, patrol scenarios", () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const router = read("src/app_router.js");
  assert.match(router, /routeName === "minhas-lojas"[^\n]*renderMyStoresScreen/);
  assert.match(router, /routeName === "privacidade"[^\n]*renderPrivacyScreen/);
  const index = read("index.html");
  ["saved_stores_logic", "saved_stores_state", "privacy_data_logic", "screen_my_stores", "screen_privacy", "styles_my_data"].forEach((name) => assert.ok(index.includes(name), name));
  assert.match(read("src/screen_business_page.js"), /buildSaveStoreButtonHtml\(business\)/);
  assert.match(read("src/screen_business_page.js"), /wireSaveStoreButton/);
  assert.match(read("src/screen_home.js"), /#\/minhas-lojas[\s\S]*#\/privacidade/);
  assert.match(read("src/screen_store_signup.js"), /href="#\/privacidade"/);
  assert.match(read("src/screen_privacy.js"), /forgetCurrentCartState\(\)/);
  ["minhas-lojas-vazio", "minhas-lojas", "privacidade-vazio", "privacidade-com-dados"].forEach((id) => assert.ok(read("tools/screen_patrol_logic.js").includes('"' + id + '"'), id));
});
