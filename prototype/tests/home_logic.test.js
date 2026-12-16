"use strict";
const test = require("node:test");
const assert = require("node:assert");
const homeLogic = require("../src/home_logic.js");

test("home: store initials skip short words", () => {
  assert.strictEqual(homeLogic.buildBusinessInitials("Lanchonete do Trevo"), "LT");
  assert.strictEqual(homeLogic.buildBusinessInitials("Doces da Dona Cida"), "DC");
  assert.strictEqual(homeLogic.buildBusinessInitials(""), "?");
});

test("home: no Entrega/Retirada switch, plantão shows address and phone (review of PR 67)", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const home = fs.readFileSync(path.join(__dirname, "..", "src", "screen_home.js"), "utf8");
  assert.doesNotMatch(home, /data-hv-mode|Retirada/);
  const duty = home.slice(home.indexOf("function buildDutyBannerHtml"), home.indexOf("var HOME_CATEGORY_ICONS"));
  assert.match(duty, /dutyPharmacy\.addressLine/);
  assert.match(duty, /dutyPharmacy\.phoneLine/);
});
