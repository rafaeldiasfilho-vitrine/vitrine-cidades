"use strict";
/* Cópia descartável do app com o piloto desligado, só para as regressões do fluxo antigo de demonstração.
   Troca a constante no arquivo da CÓPIA; o app publicado não tem chave por URL, cookie ou armazenamento. */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const SOURCE = path.join(__dirname, "..");
const PILOT_LINE = "var PILOT_MODE = true;";

function makeDemoCopy() {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-demo-"));
  fs.cpSync(SOURCE, work, { recursive: true, filter: (from) => !/node_modules|\.git$/.test(from) });
  const flagFile = path.join(work, "src", "pilot_mode_logic.js");
  const code = fs.readFileSync(flagFile, "utf8");
  if (code.split(PILOT_LINE).length !== 2) { throw new Error("demo_copy: esperava exatamente uma linha " + PILOT_LINE); }
  fs.writeFileSync(flagFile, code.replace(PILOT_LINE, "var PILOT_MODE = false;"));
  return work;
}

module.exports = { makeDemoCopy, SOURCE };
