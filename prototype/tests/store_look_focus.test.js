"use strict";
/* "Aparência da loja" redrawn by the month watcher: keyboard focus stays on the same control, permanent links included. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "src", "screen_store_look.js"), "utf8"), sandbox);
const pick = sandbox.pickStoreLookFocusKey;
const link = (href, text) => sandbox.readStoreLookControlKey({ id: "", tagName: "A", textContent: text, getAttribute: () => href });
const SEE_STORE = link("#/loja/x", "Ver a loja como o cliente vê");
const WITH_DATE = [link("#/", "←"), "#look-video", "#look-story", "#look-natal", SEE_STORE];
const WITHOUT_DATE = WITH_DATE.filter((key) => key !== "#look-natal");

test("bug a permanent link without id lost the focus when the month turned", () => {
  [0, 4].forEach((index) => {
    assert.equal(pick(WITH_DATE, index, WITHOUT_DATE), WITH_DATE[index]);
    assert.equal(pick(WITHOUT_DATE, WITHOUT_DATE.indexOf(WITH_DATE[index]), WITH_DATE), WITH_DATE[index]);
  });
});

test("when the focused date control disappears, focus moves on to the next control, never to a switch before it", () => {
  assert.equal(pick(WITH_DATE, 3, WITHOUT_DATE), SEE_STORE);
  assert.equal(pick(["#a", "#gone"], 1, ["#a"]), "#a", "nothing after it: the one before");
});

test("focus that was outside the screen's controls is left alone", () => {
  assert.equal(pick(WITH_DATE, -1, WITHOUT_DATE), "");
});
