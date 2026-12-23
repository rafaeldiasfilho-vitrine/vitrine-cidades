"use strict";
/* Roda um fluxo antigo (smoke_flow.js, overnight_reload_flow.js) numa cópia temporária com o piloto desligado.
   Uso, dentro de prototype/:  node tools/demo_regression.js smoke_flow.js */
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { makeDemoCopy } = require("./demo_copy");

const scriptName = process.argv[2];
if (!scriptName) { console.error("uso: node tools/demo_regression.js <script de tools/>"); process.exit(2); }
const work = makeDemoCopy();
console.log("Regressão de DEMONSTRAÇÃO numa cópia com PILOT_MODE = false: " + work);
/* The script runs from inside the copy, so its __dirname points at the copy. NODE_PATH lets it find Playwright. */
const nodePath = [path.join(__dirname, "..", "node_modules"), process.env.NODE_PATH].filter(Boolean).join(path.delimiter);
const result = spawnSync(process.execPath, [path.join(work, "tools", path.basename(scriptName))], { stdio: "inherit", env: { ...process.env, NODE_PATH: nodePath } });
fs.rmSync(work, { recursive: true, force: true });
process.exit(result.status === null ? 1 : result.status);
