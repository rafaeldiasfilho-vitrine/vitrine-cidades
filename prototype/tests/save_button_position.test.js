const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

test("save-store row sits in the shop head, right after the title, not after the payment chips", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "screen_business_page.js"), "utf8");
  const titleAt = source.indexOf('class="screen-title">');
  const saveAt = source.indexOf('class="store-save-row"');
  const factsAt = source.indexOf('class="store-facts"');
  assert.ok(titleAt > 0 && saveAt > titleAt && saveAt < factsAt);
});

test("privacy screen does not show a button-like chip for empty groups", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "screen_privacy.js"), "utf8");
  assert.ok(!source.includes("manager-chip-fixed"));
});
