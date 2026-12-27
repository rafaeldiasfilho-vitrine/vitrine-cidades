"use strict";
/* Cópia local e descartável do app com a demonstração ligada, para os robôs de teste e para conferir as telas sem publicar.
   A cópia libera só arquivos abertos do disco ("file:"); o app do repositório continua fechado.
     node tools/presentation_copy.js            → imprime o endereço da cópia */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const source = path.join(__dirname, "..");

function allowFilePresentation(folder) {
  const configPath = path.join(folder, "data", "environment_config.js");
  const original = fs.readFileSync(configPath, "utf8");
  const changed = original.replace("presentationHosts: []", 'presentationHosts: ["file:"]');
  if (changed === original) { throw new Error("environment_config.js sem a lista vazia esperada"); }
  fs.writeFileSync(configPath, changed);
}

function createPresentationCopy(from) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-apresentacao-"));
  fs.cpSync(from || source, folder, { recursive: true, filter: (file) => !/[\\/](tests|tools|node_modules)$/.test(file) });
  allowFilePresentation(folder);
  return folder;
}

/* Só para o roteiro que simula o banco: libera o modo servidor em "file:" numa cópia descartável. */
function allowFileServer(folder) {
  const configPath = path.join(folder, "data", "environment_config.js");
  const original = fs.readFileSync(configPath, "utf8");
  const changed = original.replace("serverHosts: []", 'serverHosts: ["file:"]');
  if (changed === original) { throw new Error("environment_config.js sem a lista de servidor esperada"); }
  fs.writeFileSync(configPath, changed);
}

module.exports = { createPresentationCopy, allowFilePresentation, allowFileServer };

if (require.main === module) {
  const folder = createPresentationCopy();
  console.log("Demonstração (só neste computador): file://" + path.join(folder, "index.html"));
}
