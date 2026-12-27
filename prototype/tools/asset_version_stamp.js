"use strict";
/* Carimba ?v=<hash> e data-integrity="sha256-..." em CSS/JS locais de index.html e cadastro.html.
   Rode após mudar arquivos em src/, styles/ ou data/:
     node tools/asset_version_stamp.js */
const fs = require("node:fs");
const path = require("node:path");
const { listLocalAssetPaths, computeAssetVersion, stampAssetVersion, stampAssetIntegrity, computeAssetIntegrity } = require("./asset_version_logic.js");

const prototypeFolder = path.join(__dirname, "..");
for (const page of ["index.html", "cadastro.html"]) {
  const pagePath = path.join(prototypeFolder, page);
  const html = fs.readFileSync(pagePath, "utf8");
  const paths = listLocalAssetPaths(html);
  const assets = new Map(paths.map((assetPath) => [assetPath, fs.readFileSync(path.join(prototypeFolder, assetPath))]));
  const assetVersion = computeAssetVersion(paths.map((assetPath) => assets.get(assetPath)));
  const hashes = new Map(Array.from(assets, ([assetPath, bytes]) => [assetPath, computeAssetIntegrity(bytes)]));
  const stampedHtml = stampAssetIntegrity(stampAssetVersion(html, assetVersion), hashes);
  fs.writeFileSync(pagePath, stampedHtml);
  console.log(page + " " + (stampedHtml === html ? "sem mudança" : "carimbado") + ": v=" + assetVersion);
}
