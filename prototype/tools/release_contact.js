"use strict";
/* Copia o prototype para uma pasta nova com o canal de contato preenchido e o carimbo de versão refeito.
     VITRINE_CONTACT_EMAIL=<endereço> node tools/release_contact.js --saida <pasta nova>
   O repositório não muda. */
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const source = path.resolve(__dirname, "..");
const outIndex = process.argv.indexOf("--saida");
const out = outIndex === -1 ? "" : path.resolve(process.argv[outIndex + 1] || "");
const email = String(process.env.VITRINE_CONTACT_EMAIL || "").trim();
function stop(message) { console.error(message); process.exit(1); }

if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) { stop("Defina VITRINE_CONTACT_EMAIL com um endereço válido."); }
if (!out) { stop("Uso: node tools/release_contact.js --saida <pasta nova>"); }
if (out === source || out.startsWith(source + path.sep)) { stop("A pasta de saída tem de ficar fora do prototype."); }
if (fs.existsSync(out)) { stop("A pasta de saída já existe: " + out); }

fs.cpSync(source, out, { recursive: true, filter: (entry) => !/[\\/](node_modules|shots|\.git)([\\/]|$)/.test(entry) });
const configPath = path.join(out, "data", "release_contact_config.js");
const config = fs.readFileSync(configPath, "utf8");
if (!config.includes('privacyEmail: ""')) { stop("Configuração inesperada em data/release_contact_config.js."); }
fs.writeFileSync(configPath, config.replace('privacyEmail: ""', 'privacyEmail: "' + email + '"'));
execFileSync(process.execPath, [path.join(out, "tools", "asset_version_stamp.js")], { stdio: "inherit" });
console.log("Versão com o canal de contato montada em " + out);
