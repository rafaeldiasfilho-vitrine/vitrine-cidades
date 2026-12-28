"use strict";
/* A screen left open while the month turns in Ibirá: a click on "Aparência da loja" is judged by the clock at the click,
   never by the moment the screen was drawn. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const readSource = (name) => fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8");
const LOGIC = ["city_clock_logic.js", "store_effect_logic.js", "store_effect_plan_logic.js", "store_effect_picker_logic.js"];

/* Draws the screen at openedAt, moves the clock to clickedAt and switches Natal; returns what the shop kept. */
function switchNatal(openedAt, clickedAt, startEffects, checked) {
  const clock = { now: Date.parse(openedAt) };
  let shop = { businessSlug: "loja", businessName: "Loja", categorySlug: "lanchonetes", merchantPlan: "plus", storeEffects: startEffects, storeEffect: "suave", menuSections: [] };
  const listeners = {};
  const extraInput = { checked, getAttribute: () => "natal", addEventListener: (type, listener) => { listeners[type] = listener; } };
  const root = { innerHTML: "", querySelectorAll: (selector) => (selector === "[data-look-extra]" ? [extraInput] : []) };
  const sandbox = {
    Intl, root, escapeHtmlText: (text) => String(text), showToastMessage: () => {},
    Date: class extends Date { constructor(...args) { if (args.length === 0) { super(clock.now); } else { super(...args); } } },
    window: { scrollY: 0, scrollTo: () => {} },
    document: { getElementById: () => ({ addEventListener: () => {} }) },
    DEMO_FOOD_BUSINESSES: [shop], MERCHANT_PANEL_BUSINESS_SLUG: "loja",
    findDemoBusinessBySlug: () => shop, replaceDemoFoodBusiness: (updated) => { shop = updated; },
    resolveMerchantPlan: () => ({ planName: "plus" }), listShowcaseProducts: () => [], buildOwnerAreaTabsHtml: () => ""
  };
  vm.createContext(sandbox);
  LOGIC.concat("screen_store_look.js").forEach((name) => vm.runInContext(readSource(name), sandbox, { filename: name }));
  vm.runInContext("renderStoreLookScreen(root)", sandbox);
  clock.now = Date.parse(clickedAt);
  listeners.change();
  return Array.from(shop.storeEffects);
}

test("bug a screen opened in December could still switch Natal on in January", () => {
  assert.deepEqual(switchNatal("2027-01-01T02:59:00Z", "2027-01-01T03:01:00Z", [], true), []);
});

test("a screen drawn just before the turn accepts Natal switched on still inside December", () => {
  assert.deepEqual(switchNatal("2026-12-31T23:00:00Z", "2027-01-01T02:59:59Z", [], true), ["natal"]);
});

test("switching Natal off keeps working after the turn", () => {
  assert.deepEqual(switchNatal("2027-01-01T02:59:00Z", "2027-01-01T03:01:00Z", ["natal"], false), []);
});

/* The watcher itself: one call per turn of the month in Ibirá, nothing on other checks, stopped on route change. */
test("bug an open screen kept the old season: the month watcher fires once at each turn", () => {
  [["2026-12-01T02:59:00Z", "2026-12-01T03:00:00Z"], ["2027-01-01T02:59:00Z", "2027-01-01T03:00:00Z"]].forEach(([before, after]) => {
    const clock = { now: Date.parse(before) };
    let tick = null, visibility = null, cleanup = null, calls = 0, running = true;
    const sandbox = {
      Intl, onTurn: () => { calls += 1; },
      Date: class extends Date { constructor(...args) { if (args.length === 0) { super(clock.now); } else { super(...args); } } },
      window: { setInterval: (callback) => { tick = callback; return 1; }, clearInterval: () => { running = false; } },
      document: { addEventListener: (type, listener) => { visibility = listener; }, removeEventListener: () => { visibility = null; } },
      registerRouteCleanup: (callback) => { cleanup = callback; }
    };
    vm.createContext(sandbox);
    ["city_clock_logic.js", "screen_plan_showcases.js"].forEach((name) => vm.runInContext(readSource(name), sandbox, { filename: name }));
    vm.runInContext("watchCityMonthChange(onTurn)", sandbox);
    tick();
    assert.equal(calls, 0, "same month: nothing redrawn");
    clock.now = Date.parse(after);
    visibility();
    tick();
    assert.equal(calls, 1, "one redraw per turn");
    cleanup();
    assert.equal(running, false);
    assert.equal(visibility, null);
  });
});
