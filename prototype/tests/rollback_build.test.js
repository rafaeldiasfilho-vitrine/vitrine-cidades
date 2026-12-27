"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { narrowCacheCleanup } = require("../tools/rollback_build.js");

/* A ativação do worker publicado (v1), como está em main. */
const published = 'var OFFLINE_CACHE_NAME = "vitrine-offline-v1";\nself.addEventListener("activate", function (activateEvent) {\n  activateEvent.waitUntil(caches.keys().then(function (cacheNames) {\n    return Promise.all(cacheNames.filter(function (cacheName) { return cacheName !== OFFLINE_CACHE_NAME; })\n      .map(function (cacheName) { return caches.delete(cacheName); }));\n  }));\n});\n';

test("volta de versão: o worker publicado passa a apagar só os caches da Vitrine", async () => {
  const deleted = [];
  let pending;
  const handlers = {};
  vm.runInNewContext(narrowCacheCleanup(published), {
    self: { addEventListener(name, handler) { handlers[name] = handler; } },
    caches: { keys: async () => ["outro-site", "vitrine-offline-v1", "vitrine-offline-v3"], delete: async (name) => { deleted.push(name); } }
  });
  handlers.activate({ waitUntil(promise) { pending = promise; } });
  await pending;
  assert.deepEqual(deleted, ["vitrine-offline-v3"]);
});

test("volta de versão: worker diferente do esperado não é alterado às cegas", () => {
  assert.throws(() => narrowCacheCleanup("self.addEventListener('activate', function () {});"), /confira à mão/);
});

test("volta de versão: recusa não deixa pacote pela metade e a mesma pasta serve na nova tentativa", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-volta-"));
  const repository = path.join(folder, "repo"), out = path.join(folder, "saida");
  const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(repository, file)), { recursive: true }); fs.writeFileSync(path.join(repository, file), text); };
  const git = (...args) => execFileSync("git", ["-C", repository, "-c", "user.email=t@t", "-c", "user.name=t", "-c", "commit.gpgsign=false", ...args], { stdio: "ignore" });
  write("index.html", "raiz");
  write("folheto/folheto.html", "folheto");
  write("prototype/tools/rollback_build.js", fs.readFileSync(path.join(__dirname, "..", "tools", "rollback_build.js"), "utf8"));
  write("prototype/sw.js", "outro worker");
  execFileSync("git", ["init", "-q", repository]);
  git("add", "-A"); git("commit", "-qm", "inesperado");
  const build = () => execFileSync(process.execPath, [path.join(repository, "prototype", "tools", "rollback_build.js"), "HEAD", out], { stdio: "pipe" });
  assert.throws(build, /confira à mão/);
  assert.deepEqual(fs.readdirSync(folder), ["repo"], "nem a saída nem a pasta provisória ficam");
  write("prototype/sw.js", published);
  git("add", "-A"); git("commit", "-qm", "esperado");
  build();
  assert.match(fs.readFileSync(path.join(out, "prototype", "sw.js"), "utf8"), /indexOf\("vitrine-offline-"\) === 0/);
  assert.deepEqual(fs.readdirSync(folder).sort(), ["repo", "saida"]);
  assert.equal(fs.readFileSync(path.join(out, "folheto", "folheto.html"), "utf8"), "folheto", "a volta também leva o folheto");
  fs.rmSync(folder, { recursive: true, force: true });
});
