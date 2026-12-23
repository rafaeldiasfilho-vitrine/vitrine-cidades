const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { makeDemoCopy, SOURCE } = require("../tools/demo_copy");

test("piloto: a demonstração só existe numa cópia de teste; o app publicado fica ligado e não lê chave nenhuma", () => {
  const appFlag = fs.readFileSync(path.join(SOURCE, "src", "pilot_mode_logic.js"), "utf8");
  const work = makeDemoCopy();
  try {
    assert.match(fs.readFileSync(path.join(work, "src", "pilot_mode_logic.js"), "utf8"), /^var PILOT_MODE = false;$/m);
    assert.match(appFlag, /^var PILOT_MODE = true;$/m);
    assert.strictEqual(fs.readFileSync(path.join(SOURCE, "src", "pilot_mode_logic.js"), "utf8"), appFlag);
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
  const sources = fs.readdirSync(path.join(SOURCE, "src")).map((name) => fs.readFileSync(path.join(SOURCE, "src", name), "utf8")).join("\n");
  assert.strictEqual((sources.match(/\bPILOT_MODE\s*=[^=]/g) || []).length, 1, "só a linha da constante atribui PILOT_MODE");
});
