"use strict";
/* Issue #88 side finding: the month of a date effect (Natal = December) follows the clock of Ibirá (America/Sao_Paulo, UTC-3),
   not the device of whoever opens the app. Instants are written in UTC, so the result must be the same whatever time zone
   runs the tests (TZ=UTC, America/Sao_Paulo, America/Los_Angeles, Pacific/Kiritimati). It does not decide the #88 rule
   (whether a date counts in the Plus 3) nor the window of December. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const effectLogic = require("../src/store_effect_logic.js");
Object.assign(globalThis, effectLogic);
Object.assign(globalThis, require("../src/store_effect_plan_logic.js"));
const picker = require("../src/store_effect_picker_logic.js");

/* [label, UTC instant, is it December in Ibirá at that instant?] */
const TURNS = [
  ["30/11 22:00 in Ibirá", "2026-12-01T01:00:00Z", false],
  ["30/11 23:59 in Ibirá", "2026-12-01T02:59:00Z", false],
  ["01/12 00:00 in Ibirá", "2026-12-01T03:00:00Z", true],
  ["31/12 20:59 in Ibirá", "2026-12-31T23:59:00Z", true],
  ["31/12 23:59 in Ibirá", "2027-01-01T02:59:00Z", true],
  ["01/01 00:00 in Ibirá", "2027-01-01T03:00:00Z", false],
  ["01/01 12:00 in Ibirá", "2027-01-01T15:00:00Z", false]
];
const plusShop = (effects) => ({ categorySlug: "lanchonetes", merchantPlan: "plus", storeEffects: effects, storeEffect: "suave" });

test("Natal season follows the city month at every turn, in any device time zone", () => {
  TURNS.forEach(([label, iso, isDecember]) => {
    assert.equal(effectLogic.isStoreEffectInSeason("natal", new Date(iso)), isDecember, label);
  });
});

test("store extras, gallery list and counter agree at the turns (plans untouched)", () => {
  TURNS.forEach(([label, iso, isDecember]) => {
    const day = new Date(iso);
    const shop = plusShop(["prateleira", "video", "story", "natal"]);
    assert.deepEqual(effectLogic.resolveStoreExtraEffects(shop, day), isDecember ? ["prateleira", "video", "story", "natal"] : ["prateleira", "video", "story"], label);
    const gallery = picker.buildStoreEffectGallery(shop, day, {});
    assert.equal(gallery.onCount, isDecember ? 4 : 3, label);
    assert.deepEqual([gallery.planCounter.countedOn, gallery.planCounter.extrasLimit], [3, 3], label + ": the counter never changes with the date");
    assert.equal(effectLogic.listStoreEffectsForCategory("lanchonetes", day).some((item) => item.effectName === "natal"), isDecember, label);
    const free = { categorySlug: "lanchonetes", merchantPlan: "free", storeEffects: ["natal"], storeEffect: "suave" };
    assert.deepEqual(effectLogic.resolveStoreExtraEffects(free, day), [], label + ": Grátis never gets a date");
  });
});

test("turning Natal on follows the city month too", () => {
  assert.equal(picker.setStoreExtraEffectInBusiness(plusShop([]), "natal", true, new Date("2026-12-01T03:00:00Z")).code, "SUCCESS_EFFECT_UPDATED");
  assert.equal(picker.setStoreExtraEffectInBusiness(plusShop([]), "natal", true, new Date("2027-01-01T03:00:00Z")).code, "ERROR_EFFECT_OUT_OF_SEASON");
});

test("a missing or invalid date is still out of season", () => {
  assert.equal(effectLogic.isStoreEffectInSeason("natal", undefined), false);
  assert.equal(effectLogic.isStoreEffectInSeason("natal", new Date("nada")), false);
  assert.equal(effectLogic.isStoreEffectInSeason("prateleira", undefined), true, "effects without a date always exist");
});

test("the garland on the store page uses the same city month when it reads the clock", () => {
  const readSource = (name) => fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8");
  TURNS.forEach(([label, iso, isDecember]) => {
    const instant = Date.parse(iso);
    const sandbox = {
      Intl, escapeHtmlText: (text) => String(text),
      Date: class extends Date { constructor(...args) { if (args.length === 0) { super(instant); } else { super(...args); } } }
    };
    vm.createContext(sandbox);
    ["city_clock_logic.js", "store_effect_logic.js", "store_effect_plan_logic.js", "screen_plan_showcases.js"].forEach((name) => vm.runInContext(readSource(name), sandbox, { filename: name }));
    vm.runInContext("function buildSeasonBulbsHtml() { return ''; }", sandbox);
    const html = vm.runInContext('buildSeasonGarlandHtml({ businessName: "Loja", categorySlug: "lanchonetes", merchantPlan: "plus", storeEffects: ["natal"] })', sandbox);
    assert.equal(html.indexOf("season-garland") !== -1, isDecember, label);
  });
});
