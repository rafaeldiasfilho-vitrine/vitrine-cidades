"use strict";
/* Gera o site para publicar em HTTP(S), com o atributo integrity nativo em cada CSS/JS. Sem ele, a primeira abertura
   (ainda sem service worker) pode rodar arquivos de outro deploy. O fonte fica sem integrity porque o navegador recusa
   esse atributo em file://.
     node tools/web_release_build.js <pasta nova, fora do repositório>
   A saída tem os mesmos caminhos do site atual (index.html que leva para prototype/, e o folheto/ como está no ar), para QR, convite e app instalado
   continuarem no mesmo endereço. Publique-a como raiz, sem transformar os arquivos depois (minificar ou mudar fim de
   linha quebra a conferência). Para abrir com duplo clique, use o fonte. */
const fs = require("node:fs");
const path = require("node:path");
const { listLocalAssetPaths, computeAssetVersion, stampAssetVersion, stampAssetIntegrity, computeAssetIntegrity, addNativeIntegrity } = require("./asset_version_logic.js");

const source = path.join(__dirname, "..");
/* Só o que o site serve. Lista do que entra, não do que sai: pasta nova, .env, node_modules ou atalho ficam fora. */
const publicFiles = ["index.html", "cadastro.html", "sw.js", "manifest.webmanifest"];
const publicFolders = ["assets", "data", "src", "styles"];
const publicExtensions = /\.(js|css|png|jpe?g|webp|svg|woff2|mp4)$/i;
/* Licença das fontes e crédito das fotos acompanham os arquivos. */
const attributionFiles = ["LICENCAS.md", "CREDITOS.md"];
function copyPublic(relativePath) {
  const from = path.join(source, relativePath);
  const stats = fs.lstatSync(from);
  const name = path.basename(from);
  if (stats.isSymbolicLink() || name.startsWith(".") || name === "node_modules") { return; }
  if (stats.isDirectory()) { fs.readdirSync(from).forEach((child) => copyPublic(path.join(relativePath, child))); return; }
  if (!stats.isFile() || (!publicFiles.includes(relativePath) && !publicExtensions.test(name) && !(relativePath.startsWith("assets") && attributionFiles.includes(name)))) { return; }
  const to = path.join(target, relativePath);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}
const repository = path.join(source, "..");
const site = process.argv[2] ? path.resolve(process.argv[2]) : "";
let staging = "", target = "";
function stop(message) { console.error(message); process.exit(1); }
if (!site) { stop("Uso: node tools/web_release_build.js <pasta nova>"); }
if (site === repository || site.startsWith(repository + path.sep)) { stop("A saída precisa ficar fora de " + repository); }
if (fs.existsSync(site) && fs.readdirSync(site).length) { stop("A pasta já tem arquivos: " + site); }

/* Monta ao lado e só entrega depois de tudo certo: uma falha no meio não deixa site pela metade na pasta de saída. */
fs.mkdirSync(path.dirname(site), { recursive: true });
staging = fs.mkdtempSync(path.join(path.dirname(site), ".site-provisorio-"));
process.on("exit", () => fs.rmSync(staging, { recursive: true, force: true }));
target = path.join(staging, "prototype");
publicFiles.concat(publicFolders).forEach(copyPublic);
fs.copyFileSync(path.join(repository, "index.html"), path.join(staging, "index.html"));
/* O folheto e o QR independentes já são servidos hoje; publicar o site inteiro sem eles os tiraria do ar. Manter como estão é
   o padrão; retirar ou trocar é decisão do dono. */
fs.mkdirSync(path.join(staging, "folheto"), { recursive: true });
["folheto.html", "folheto.pdf", "folheto-previa.png", "qr-vitrine.png", "qr-vitrine.svg"].forEach((name) => fs.copyFileSync(path.join(repository, "folheto", name), path.join(staging, "folheto", name)));
/* Os hashes saem dos bytes copiados, não do que estava carimbado no fonte. */
for (const page of ["index.html", "cadastro.html"]) {
  const pagePath = path.join(target, page);
  const html = fs.readFileSync(pagePath, "utf8");
  const paths = listLocalAssetPaths(html);
  const assets = new Map(paths.map((assetPath) => [assetPath, fs.readFileSync(path.join(target, assetPath))]));
  const hashes = new Map(Array.from(assets, ([assetPath, bytes]) => [assetPath, computeAssetIntegrity(bytes)]));
  const stamped = stampAssetIntegrity(stampAssetVersion(html, computeAssetVersion(paths.map((assetPath) => assets.get(assetPath)))), hashes);
  fs.writeFileSync(pagePath, addNativeIntegrity(stamped));
}
fs.chmodSync(staging, 0o755);
if (fs.existsSync(site)) { fs.rmdirSync(site); }
fs.renameSync(staging, site);
console.log("site para publicar em " + site);
