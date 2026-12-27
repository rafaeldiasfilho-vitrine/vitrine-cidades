"use strict";
/* Cache-busting for GitHub Pages: every local CSS/JS link in index.html carries ?v=<hash of all those files>.
   The version separates cache keys, but does not prove bytes from a host that ignores queries.
   data-integrity records the SHA-256 of each script/style of this release; sw.js checks it before caching.
   Not the browser's integrity attribute: that one blocks every file when the app is opened by file://. Pure. */
const crypto = require("node:crypto");

const LOCAL_ASSET_PATTERN = /(<(?:script|link)\b[^>]*?\b(?:src|href)=")((?:src|styles|data)\/[^"?#]+\.(?:js|css))(?:\?v=[0-9a-f]+)?(")/g;

function listLocalAssetPaths(indexHtml) {
  return Array.from(String(indexHtml).matchAll(LOCAL_ASSET_PATTERN), (match) => match[2]);
}

function computeAssetVersion(assetContents) {
  const hash = crypto.createHash("sha256");
  assetContents.forEach((assetContent) => { hash.update(assetContent); hash.update("\0"); });
  return hash.digest("hex").slice(0, 10);
}

function stampAssetVersion(indexHtml, assetVersion) {
  return String(indexHtml).replace(LOCAL_ASSET_PATTERN, (whole, before, assetPath, after) => before + assetPath + "?v=" + assetVersion + after);
}

/* Keep the generated integrity attribute immediately after the src/href so existing URL guards keep working. */
function stampAssetIntegrity(html, hashes) {
  return String(html).replace(/(<(?:script|link)\b[^>]*?\b(?:src|href)=")((?:src|styles|data)\/[^"?#]+\.(?:js|css))(?:\?v=[0-9a-f]+)?(")(?: data-integrity="[^"]*")?/g,
    (whole, before, assetPath) => {
      if (!hashes.has(assetPath)) { throw new Error("Integridade não calculada: " + assetPath); }
      const url = whole.match(/(?:src|href)="([^"]+)"/)[1];
      return before + url + '" data-integrity="' + hashes.get(assetPath) + '"';
    });
}
/* Só para a cópia publicada em HTTP(S): o navegador passa a recusar o arquivo que não bate, mesmo sem service worker. */
function addNativeIntegrity(html) {
  return String(html).replace(/ data-integrity="(sha256-[A-Za-z0-9+\/]{43}=)"/g, ' integrity="$1" data-integrity="$1"');
}
function computeAssetIntegrity(assetBytes) {
  return "sha256-" + crypto.createHash("sha256").update(assetBytes).digest("base64");
}
module.exports = { listLocalAssetPaths, computeAssetVersion, stampAssetVersion, stampAssetIntegrity, computeAssetIntegrity, addNativeIntegrity };
