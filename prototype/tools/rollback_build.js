"use strict";
/* Monta o pacote para VOLTAR à versão já publicada sem apagar o cache de outros sites do mesmo endereço.
     node tools/rollback_build.js <ref do git da versão publicada> <pasta nova, fora do repositório>
   O worker daquela versão apaga TODOS os caches da origem ao ativar (no GitHub Pages a origem é da conta inteira).
   O pacote é a versão publicada com essa única linha trocada: apaga só os caches "vitrine-offline-*".
   Não basta reverter os arquivos no git: o sw.js antigo voltaria junto. */
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const BROAD = "return cacheName !== OFFLINE_CACHE_NAME;";
const NARROW = 'return cacheName.indexOf("vitrine-offline-") === 0 && cacheName !== OFFLINE_CACHE_NAME;';

/* Falha em vez de adivinhar: se o worker daquela versão for outro, alguém precisa olhar. */
function narrowCacheCleanup(worker) {
  if (worker.split(BROAD).length !== 2) { throw new Error("O sw.js dessa versão não tem a limpeza esperada; confira à mão."); }
  return worker.replace(BROAD, NARROW);
}

function build(ref, site) {
  const repository = path.resolve(__dirname, "..", "..");
  if (site === repository || site.startsWith(repository + path.sep)) { throw new Error("A saída precisa ficar fora de " + repository); }
  if (fs.existsSync(site) && fs.readdirSync(site).length) { throw new Error("A pasta já tem arquivos: " + site); }
  const archive = execFileSync("git", ["-C", repository, "archive", "--format=tar", ref, "index.html", "folheto", "prototype"], { maxBuffer: 256 * 1024 * 1024 });
  /* Monta ao lado e só entrega depois de validar: uma recusa não pode deixar na pasta de saída um pacote com o worker original. */
  fs.mkdirSync(path.dirname(site), { recursive: true });
  const staging = fs.mkdtempSync(path.join(path.dirname(site), ".volta-provisoria-"));
  try {
    execFileSync("tar", ["-x", "-C", staging], { input: archive });
    const worker = path.join(staging, "prototype", "sw.js");
    fs.writeFileSync(worker, narrowCacheCleanup(fs.readFileSync(worker, "utf8")));
    fs.chmodSync(staging, 0o755);
    if (fs.existsSync(site)) { fs.rmdirSync(site); }
    fs.renameSync(staging, site);
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

module.exports = { narrowCacheCleanup };
if (require.main === module) {
  const [ref, site] = process.argv.slice(2);
  if (!ref || !site) { console.error("Uso: node tools/rollback_build.js <ref publicada> <pasta nova>"); process.exit(1); }
  try { build(ref, path.resolve(site)); } catch (error) { console.error(error.message); process.exit(1); }
  console.log("pacote de volta em " + path.resolve(site));
}
