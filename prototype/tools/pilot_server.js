"use strict";
/* Servidor local dos aceites do piloto: serve a pasta do app só nesta máquina. */
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };

async function serveApp(appFolder) {
  const server = http.createServer((request, response) => {
    let file = path.join(appFolder, decodeURIComponent(request.url.split("?")[0]));
    if (file.endsWith(path.sep)) { file += "index.html"; }
    if (!file.startsWith(appFolder) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { response.statusCode = 404; return response.end(); }
    if (TYPES[path.extname(file)]) { response.setHeader("content-type", TYPES[path.extname(file)]); }
    response.end(fs.readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, origin: "http://127.0.0.1:" + server.address().port };
}

module.exports = { serveApp };
