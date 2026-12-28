"use strict";
/* Regressão #94: a RD Engenharia é real, então a descrição do link, o manifest e a das abas não podem dizer que todos os comércios são inventados. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const prototypeFolder = path.join(__dirname, "..");
const read = (relativePath) => fs.readFileSync(path.join(prototypeFolder, relativePath), "utf8");

test("descrições não chamam todos os comércios de inventados e citam a exceção", () => {
  ["link_preview_config.json", "manifest.webmanifest", "src/page_meta_logic.js", "index.html", "../index.html"].forEach((file) => {
    assert.doesNotMatch(read(file), /com comércios inventados/, file);
    assert.match(read(file), /salvo a RD Engenharia \(real\)/, file);
  });
});
