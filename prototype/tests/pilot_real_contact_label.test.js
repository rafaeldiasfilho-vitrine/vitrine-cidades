"use strict";
/* Regressão (#94): no piloto o formulário de orçamento fica escondido, então o bloco de contato tem de dizer que o WhatsApp é real. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "..", "src", "screen_pilot.js"), "utf8");

test("o botão de WhatsApp do piloto vem com o aviso de contato real", () => {
  assert.match(source, /Chamar no WhatsApp<\/a>' \+\s*'<p class="muted-text"><strong>Contato real:<\/strong> este é o WhatsApp de /);
});
