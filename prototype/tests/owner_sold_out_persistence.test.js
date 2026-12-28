"use strict";
/* Regression (22/12 round, issue #2): "Acabou" marked in the owner panel disappeared on reload while the opening hours
   stayed. The mark is now kept on this device per store and product until the owner marks it available again
   (Rafael, 22/12: no expiry at midnight), and never touches another store or product. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { DEMO_FOOD_BUSINESSES } = require("../data/demo_food_businesses_data.js");

function loadStateModule(storageObject, fixedNow) {
  const food = JSON.parse(JSON.stringify(DEMO_FOOD_BUSINESSES));
  const RealDate = Date;
  class FixedDate extends RealDate { constructor(...args) { super(...(args.length ? args : [fixedNow])); } static now() { return new RealDate(fixedNow).getTime(); } }
  const sandbox = {
    window: { localStorage: { getItem: (key) => (key in storageObject ? storageObject[key] : null), setItem: (key, value) => { storageObject[key] = String(value); } } },
    DEMO_FOOD_BUSINESSES: food, DEMO_PHARMACIES: [], DEMO_SERVICE_BUSINESSES: [], DEMO_RETAIL_BUSINESSES: [], Date: FixedDate,
    formatLocalIsoDate: (date) => new RealDate(date.getTime() - 3 * 3600000).toISOString().slice(0, 10),
    applyVacationToBusiness: () => ({ code: "NONE" }), applyClosedTodayToBusiness: () => ({ code: "NONE" }), applyTodayHoursToBusiness: () => ({ code: "NONE" }),
    setProductSoldOutInBusiness: require("../src/merchant_demo_logic.js").setProductSoldOutInBusiness
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/owner_daily_state.js"), "utf8"), sandbox);
  return sandbox;
}
const firstProduct = (business) => business.menuSections[0].products[0];
const NOON_MONDAY = Date.UTC(2026, 11, 7, 15, 0);

test("an 'Acabou' mark survives a reload, only for that store", () => {
  const storage = {};
  const firstLoad = loadStateModule(storage, NOON_MONDAY);
  const [storeA, storeB] = firstLoad.DEMO_FOOD_BUSINESSES;
  const productSlug = firstProduct(storeA).productSlug;
  firstLoad.setProductSoldOutMark(storeA.businessSlug, productSlug, true);
  const reloaded = loadStateModule(storage, NOON_MONDAY);
  assert.equal(firstProduct(reloaded.DEMO_FOOD_BUSINESSES[0]).soldOut, true);
  assert.notEqual(firstProduct(reloaded.DEMO_FOOD_BUSINESSES[1]).soldOut, true);
  assert.equal(storeB.businessSlug, reloaded.DEMO_FOOD_BUSINESSES[1].businessSlug);
});

test("the mark stays after the day changes and only the owner saying it is back removes it", () => {
  const storage = {};
  const day1 = loadStateModule(storage, NOON_MONDAY);
  const store = day1.DEMO_FOOD_BUSINESSES[0]; const slug = firstProduct(store).productSlug;
  day1.setProductSoldOutMark(store.businessSlug, slug, true);
  assert.equal(firstProduct(loadStateModule(storage, NOON_MONDAY + 86400000).DEMO_FOOD_BUSINESSES[0]).soldOut, true);
  assert.equal(firstProduct(loadStateModule(storage, NOON_MONDAY + 40 * 86400000).DEMO_FOOD_BUSINESSES[0]).soldOut, true);
  day1.setProductSoldOutMark(store.businessSlug, slug, false);
  assert.notEqual(firstProduct(loadStateModule(storage, NOON_MONDAY).DEMO_FOOD_BUSINESSES[0]).soldOut, true);
});

test("the panel saves the mark when the owner toggles the switch", () => {
  assert.match(fs.readFileSync(path.join(__dirname, "../src/screen_merchant_panel.js"), "utf8"), /setProductSoldOutMark\(/);
});

test("only the marked product of the marked store is affected", () => {
  const storage = {};
  const state = loadStateModule(storage, NOON_MONDAY);
  const store = state.DEMO_FOOD_BUSINESSES[0];
  const products = store.menuSections.flatMap((section) => section.products);
  state.setProductSoldOutMark(store.businessSlug, products[0].productSlug, true);
  const reloaded = loadStateModule(storage, NOON_MONDAY + 86400000);
  const reloadedProducts = reloaded.DEMO_FOOD_BUSINESSES[0].menuSections.flatMap((section) => section.products);
  assert.equal(reloadedProducts[0].soldOut, true);
  assert.ok(reloadedProducts.slice(1).every((product) => product.soldOut !== true || products.find((p) => p.productSlug === product.productSlug).soldOut === true));
  reloaded.DEMO_FOOD_BUSINESSES.slice(1).forEach((other) => other.menuSections.forEach((section) => section.products.forEach((product) => {
    const original = state.DEMO_FOOD_BUSINESSES.find((b) => b.businessSlug === other.businessSlug).menuSections.flatMap((s) => s.products).find((p) => p.productSlug === product.productSlug);
    assert.equal(product.soldOut === true, original.soldOut === true);
  })));
});
