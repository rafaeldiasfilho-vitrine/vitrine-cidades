"use strict";
/* Primeira atualização a partir da versão publicada (main, cache v1, worker antigo) para esta cópia.
   Aquece o aparelho com a main, "publica" esta cópia com uma falha num arquivo (conexão cortada, 404 ou 503) e olha a
   loja e o QR da mesa 7: online com a falha, sem rede e depois de recuperar. Aceito: app novo inteiro ou aviso claro.
   Reprova: tela antiga, tela em branco ou "Algo deu errado". HTTPS local, dados fictícios, nada é
   clicado; o Chromium só resolve 127.0.0.1 (vale para o worker).
   Uso: node tools/cache_upgrade_flow.js [--base <ref da main>] [--nova <pasta prototype>] [--etapas]   (precisa de git, tar e openssl) */
const { launchOffline } = require("./offline_browser.js");
const https = require("node:https"), fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const argValue = (name, fallback) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback);
const prototypeDir = path.resolve(__dirname, "..");
const baseRef = argValue("--base", "origin/main");
const staged = process.argv.includes("--etapas");
const newDir = path.resolve(argValue("--nova", prototypeDir));
const STORE = "lanchonete-do-trevo-demo", SHOP = "#/loja/" + STORE, TABLE = "#/mesa/" + STORE + "/7";
const ALL = "*";
const FAULTS = ["corta", "404", "503"];
const FILES = ["/src/screen_business_page.js", "/src/screen_store_hero.js", "/src/cart_state.js"];
const CASES = [{ name: "controle", files: [], fault: "corta" }]
  .concat(...FAULTS.map((fault) => FILES.map((file) => ({ name: fault + " " + path.basename(file), files: [file], fault }))))
  .concat([{ name: "corta app_router.js", files: ["/src/app_router.js"], fault: "corta" }, { name: "503 styles_base.css", files: ["/styles/styles_base.css"], fault: "503" },
    { name: "rede cai logo depois do HTML", files: [ALL], fault: "corta" }]);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const copyApp = (from, to) => fs.cpSync(from, to, { recursive: true, filter: (src) => !/[\\/](shots|node_modules|\.git)([\\/]|$)/.test(src) });

async function classify(page) {
  const broken = { kind: "quebrado", text: "sem página (erro do navegador)" };
  return Promise.race([sleep(6000).then(() => broken), page.evaluate(() => {
    const root = document.getElementById("screen-root");
    const text = (root ? root.innerText : "").replace(/\s+/g, " ").trim();
    let kind = "quebrado";
    if (window.vitrineLoadFailed && /Chame o garçom ou peça no balcão|Conecte-se e tente de novo/.test(text)) { kind = "aviso"; }
    else if (text && !/Algo deu errado/.test(text) && !window.vitrineLoadFailed) { kind = document.querySelector('link[href*="styles_fonts.css"]') ? "novo" : "ANTIGO"; }
    return { kind, text: text.slice(0, 80) };
  }).catch(() => broken)]);
}
/* Vai ao endereço e recarrega, como quem abre o app ou lê o QR. */
async function open(page, base, hash) {
  await page.goto(base + hash, { waitUntil: "commit", timeout: 8000 }).catch(() => {});
  await page.reload({ waitUntil: "commit", timeout: 8000 }).catch(() => {});
  await sleep(2200);
  return classify(page);
}
async function waitFor(page, check, ms) {
  const limit = Date.now() + ms;
  while (Date.now() < limit) { if (await page.evaluate(check).catch(() => false)) { return true; } await sleep(200); }
  return false;
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-upgrade-"));
  const oldDir = path.join(tmp, "antiga"), nextDir = path.join(tmp, "nova"), laterDir = path.join(tmp, "seguinte");
  fs.mkdirSync(oldDir);
  execFileSync("tar", ["-x", "-C", oldDir], { input: execFileSync("git", ["-C", path.join(prototypeDir, ".."), "archive", "--format=tar", baseRef, "prototype"], { maxBuffer: 256 * 1024 * 1024 }) });
  copyApp(newDir, path.join(nextDir, "prototype")); copyApp(newDir, path.join(laterDir, "prototype"));
  const stageDir = path.join(tmp, "etapa1");
  copyApp(path.join(oldDir, "prototype"), path.join(stageDir, "prototype")); fs.copyFileSync(path.join(newDir, "sw.js"), path.join(stageDir, "prototype", "sw.js"));
  /* Um segundo deploy fica com bytes diferentes e SRI/carimbo correspondentes, não só query inventada. */
  fs.appendFileSync(path.join(laterDir, "prototype", "src", "screen_cart_checkout.js"), "\n/* outro deploy para teste */\n");
  execFileSync(process.execPath, [path.join(laterDir, "prototype", "tools", "asset_version_stamp.js")]);
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=127.0.0.1"], { stdio: "ignore" });
  const state = { root: oldDir, files: [], fault: "corta", down: false };
  const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0]); if (p.endsWith("/")) { p += "index.html"; }
    const rel = p.replace(/^\/prototype/, "");
    const hit = state.files.includes(rel) || (state.files.includes(ALL) && /^\/(src|styles|data)\//.test(rel));
    if (state.down || (hit && state.fault === "corta")) { return req.socket.destroy(); }
    if (hit) { res.writeHead(Number(state.fault), { "content-type": "text/plain" }); return res.end(state.fault); }
    const file = path.join(state.root, p);
    if (!file.startsWith(state.root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end("404"); }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream", "cache-control": "no-cache" }); fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "https://127.0.0.1:" + server.address().port + "/prototype/";
  const browser = await launchOffline(chromium, { args: ["--ignore-certificate-errors", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] }, { routes: false }); /* sem context.route, que desliga o cache HTTP do Playwright; o coletor local, o DNS fechado e no_network.sh continuam barrando a saída */
  const problems = [], lines = [];
  const show = (s) => s.kind;
  const judge = (tag, label, s, allowed) => {
    if (!allowed.includes(s.kind)) { problems.push(tag + " / " + label + ": " + show(s) + " — \"" + s.text + "\""); }
  };
  async function warmOld() {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "pt-BR", serviceWorkers: "allow" });
    const page = await context.newPage();
    state.root = oldDir; state.files = []; state.down = false;
    await page.goto(base);
    await waitFor(page, () => Boolean(navigator.serviceWorker.controller), 15000);
    await page.goto(base + SHOP); await page.reload(); await sleep(2500);
    const before = await classify(page);
    if (before.kind !== "ANTIGO") { problems.push("preparo: a base deveria ser o app antigo, veio " + show(before)); }
    if (staged) {
      /* Etapa 1 da alternativa: publica só o sw.js novo por cima do app antigo e o aparelho reconecta uma vez. */
      state.root = stageDir;
      await open(page, base, SHOP); await sleep(3000); await open(page, base, SHOP);
    }
    return { context, page };
  }
  async function run(tag, testCase, context, page) {
    state.files = testCase.files; state.fault = testCase.fault;
    const onlineShop = await open(page, base, SHOP), onlineTable = await open(page, base, TABLE);
    state.down = true;
    const offlineShop = await open(page, base, SHOP), offlineTable = await open(page, base, TABLE);
    state.down = false; state.files = [];
    const backShop = await open(page, base, SHOP), backTable = await open(page, base, TABLE);
    lines.push("- " + tag + " | com falha: loja " + show(onlineShop) + ", mesa " + show(onlineTable) + " | sem rede: loja " + show(offlineShop) + ", mesa " + show(offlineTable) + " | recuperado: loja " + show(backShop) + ", mesa " + show(backTable));
    judge(tag, "com falha, loja", onlineShop, ["novo", "aviso"]); judge(tag, "com falha, mesa", onlineTable, ["novo", "aviso"]);
    judge(tag, "sem rede, loja", offlineShop, ["novo", "aviso"]); judge(tag, "sem rede, mesa", offlineTable, ["novo", "aviso"]);
    judge(tag, "recuperado, loja", backShop, ["novo"]); judge(tag, "recuperado, mesa", backTable, ["novo"]);
    await context.close();
  }
  for (const testCase of CASES) {
    const { context, page } = await warmOld();
    state.root = nextDir;
    await run("1ª atualização, " + testCase.name, testCase, context, page);
  }
  /* Deploy seguinte, já com o worker novo instalado. */
  for (const testCase of [CASES[0], { name: "corta screen_business_page.js", files: ["/src/screen_business_page.js"], fault: "corta" }, { name: "503 screen_cart_checkout.js", files: ["/src/screen_cart_checkout.js"], fault: "503" }, CASES[CASES.length - 1]]) {
    const { context, page } = await warmOld();
    state.root = nextDir;
    await open(page, base, SHOP); await sleep(3000); await open(page, base, SHOP);
    state.root = laterDir;
    await run("deploy seguinte, " + testCase.name, testCase, context, page);
  }
  /* Mesma versão já instalada e o servidor responde 503 a um arquivo: o worker novo usa a cópia guardada. */
  {
    const { context, page } = await warmOld();
    state.root = nextDir;
    await open(page, base, SHOP); await sleep(3000); await open(page, base, SHOP);
    state.files = ["/src/screen_cart_checkout.js"]; state.fault = "503";
    const shop = await open(page, base, SHOP), table = await open(page, base, TABLE);
    lines.push("- sem deploy novo, 503 screen_cart_checkout.js | loja " + show(shop) + ", mesa " + show(table));
    judge("sem deploy novo, 503", "loja", shop, ["novo"]); judge("sem deploy novo, 503", "mesa", table, ["novo"]);
    await context.close();
  }
  /* O botão "Tentar de novo" do aviso mantém o endereço do QR. */
  {
    const { context, page } = await warmOld();
    state.root = nextDir; state.files = ["/src/screen_cart_checkout.js"]; state.fault = "corta";
    const before = await open(page, base, TABLE);
    state.files = [];
    await page.click("#screen-root button", { timeout: 3000 }).catch(() => {});
    await sleep(2500);
    const after = await classify(page), hash = await page.evaluate(() => window.location.hash).catch(() => "?");
    lines.push("- tentar de novo | antes " + show(before) + ", depois " + show(after) + " em " + hash);
    if (before.kind === "aviso") { judge("tentar de novo", "depois", after, ["novo"]); if (hash !== TABLE) { problems.push("tentar de novo perdeu o endereço do QR: " + hash); } }
    await context.close();
  }
  /* Fora da aprovação: quem não reconecta depois da publicação continua com o app antigo. Só registrado. */
  const { context, page } = await warmOld();
  state.root = nextDir; state.down = true;
  lines.push("- registro (não reprova): aparelho que não reconectou | loja " + show(await open(page, base, SHOP)) + ", mesa " + show(await open(page, base, TABLE)));
  await context.close();
  await browser.close(); server.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(lines.join("\n"));
  if (problems.length) { console.log("FALHOU (" + problems.length + "):\n- " + problems.join("\n- ")); process.exit(1); }
  console.log("Atualização: sempre o app novo inteiro ou aviso claro, nunca tela antiga, em branco ou com erro.");
}
main().catch((e) => { console.error(e); process.exit(2); });
