"use strict";
/* A cópia que vai para HTTP(S) leva o integrity nativo: sem service worker, é o navegador que recusa arquivo de outro deploy. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const source = path.join(__dirname, "..");
const tool = path.join(source, "tools", "web_release_build.js");
const sri = (file) => "sha256-" + createHash("sha256").update(fs.readFileSync(file)).digest("base64");

test("web_release_build: todo CSS/JS de index e cadastro sai com integrity dos bytes copiados; o fonte não muda", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-web-"));
  const out = path.join(folder, "prototype");
  const before = fs.readFileSync(path.join(source, "index.html"), "utf8");
  execFileSync(process.execPath, [tool, folder]);
  assert.deepEqual(fs.readdirSync(folder).sort(), ["folheto", "index.html", "prototype"]);
  for (const name of ["folheto.html", "folheto.pdf", "folheto-previa.png", "qr-vitrine.png", "qr-vitrine.svg"]) {
    assert.deepEqual(fs.readFileSync(path.join(folder, "folheto", name)), fs.readFileSync(path.join(source, "..", "folheto", name)), "folheto/" + name + " segue igual");
  }
  assert.equal(fs.readFileSync(path.join(folder, "index.html"), "utf8"), fs.readFileSync(path.join(source, "..", "index.html"), "utf8"), "o redirecionador da raiz segue igual");
  for (const page of ["index.html", "cadastro.html"]) {
    const html = fs.readFileSync(path.join(out, page), "utf8");
    const tags = Array.from(html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="((?:src|styles|data)\/[^"?]+)\?v=[0-9a-f]+"[^>]*>/g));
    assert.ok(tags.length >= 9, page);
    for (const [tag, file] of tags) {
      const hash = sri(path.join(out, file));
      assert.ok(tag.includes(' integrity="' + hash + '"'), page + " integrity " + file);
      assert.ok(tag.includes(' data-integrity="' + hash + '"'), page + " data-integrity " + file);
    }
  }
  assert.ok(fs.existsSync(path.join(out, "sw.js")));
  assert.ok(!fs.existsSync(path.join(out, "tests")) && !fs.existsSync(path.join(out, "tools")));
  assert.equal(fs.readFileSync(path.join(source, "index.html"), "utf8"), before);
  fs.rmSync(folder, { recursive: true, force: true });
});

test("web_release_build: não escreve dentro do app nem em pasta que já tem arquivos", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-web-"));
  fs.writeFileSync(path.join(folder, "algo.txt"), "x");
  for (const target of [folder, path.join(source, "saida-web"), source]) {
    assert.throws(() => execFileSync(process.execPath, [tool, target], { stdio: "pipe" }));
  }
  assert.ok(!fs.existsSync(path.join(source, "saida-web")));
  fs.rmSync(folder, { recursive: true, force: true });
});

test("web_release_build: só vai o que o site serve (sem .env, dependências, atalhos, docs ou capturas)", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-web-"));
  const copy = path.join(folder, "fonte", "prototype");
  fs.cpSync(source, copy, { recursive: true });
  fs.copyFileSync(path.join(source, "..", "index.html"), path.join(folder, "fonte", "index.html"));
  fs.cpSync(path.join(source, "..", "folheto"), path.join(folder, "fonte", "folheto"), { recursive: true });
  for (const file of [".env.fixture", "node_modules/x/a.js", "src/.env", "src/node_modules/a.js", "src/nota.txt", "rascunho.js", "data/LEIAME.md"]) {
    fs.mkdirSync(path.dirname(path.join(copy, file)), { recursive: true });
    fs.writeFileSync(path.join(copy, file), "marcador");
  }
  fs.writeFileSync(path.join(folder, "fora.js"), "marcador");
  fs.symlinkSync(path.join(folder, "fora.js"), path.join(copy, "src", "atalho.js"));
  const out = path.join(folder, "saida", "prototype");
  const run = () => execFileSync(process.execPath, [path.join(copy, "tools", "web_release_build.js"), path.join(folder, "saida")], { stdio: "pipe" });
  const qr = path.join(folder, "fonte", "folheto", "qr-vitrine.svg");
  fs.renameSync(qr, qr + ".fora");
  assert.throws(run, "sem o QR o build falha");
  assert.deepEqual(fs.readdirSync(folder).sort(), ["fonte", "fora.js"], "nem saída pela metade nem pasta provisória");
  fs.renameSync(qr + ".fora", qr);
  run();
  assert.deepEqual(fs.readdirSync(out).sort(), ["assets", "cadastro.html", "data", "index.html", "manifest.webmanifest", "src", "styles", "sw.js"]);
  for (const file of ["src/.env", "src/node_modules", "src/nota.txt", "src/atalho.js", "data/LEIAME.md"]) { assert.ok(!fs.existsSync(path.join(out, file)), file); }
  const manifest = JSON.parse(fs.readFileSync(path.join(out, "manifest.webmanifest"), "utf8"));
  assert.ok(fs.existsSync(path.join(out, "assets", "fonts", "LICENCAS.md")), "licença das fontes");
  for (const icon of manifest.icons) { assert.ok(fs.existsSync(path.join(out, icon.src.split("?")[0])), icon.src); }
  fs.rmSync(folder, { recursive: true, force: true });
});
