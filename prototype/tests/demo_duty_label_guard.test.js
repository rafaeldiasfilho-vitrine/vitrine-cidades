"use strict";
/* Regressão: com telefone fictício, o plantão tem de se declarar fictício no próprio cartão, na Início e na tela Plantão.
   Sem isso alguém pode ligar achando que é a farmácia de plantão de verdade. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", "src", file), "utf8");

["screen_home.js", "screen_pharmacy_duty.js"].forEach((file) => {
  test(file + ": o cartão do plantão de demonstração diz que é fictício", () => {
    assert.match(read(file), /callAction\.code === "SUCCESS_DEMO_CALL"[^\n]*Plantão de demonstração \(fictício\)/);
  });
});
