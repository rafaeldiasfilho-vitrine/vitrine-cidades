"use strict";
/* Ensaio do site gerado por web_release_build.js, servido por HTTPS local no mesmo caminho do site atual
   (/vitrine-cidades/): links e QR antigos, convite, escopo e identidade do app instalado, primeira visita misturada,
   troca a partir da versão anterior, volta e ida de novo. Dados fictícios; nada é enviado.
     node tools/served_artifact_flow.js [--base <ref do git publicado hoje>]      (precisa de openssl; --base, de git e tar)
   Com --base a volta é a do pacote de rollback_build.js.
   Sem --base, a "versão anterior" é o próprio fonte, servido como o GitHub Pages serve hoje. Não vale por hospedagem real,
   Safari, aparelho nem QR físico. */
const { launchOffline } = require("./offline_browser.js");
const https = require("node:https"), fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { execFileSync } = require("node:child_process"), { createHash } = require("node:crypto");
const { chromium } = require("playwright");

const MOUNT = "/vitrine-cidades/";
const repository = path.resolve(__dirname, "..", "..");
const baseRef = process.argv.includes("--base") ? process.argv[process.argv.indexOf("--base") + 1] : "";
const STORE = "lanchonete-do-trevo-demo";
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".mp4": "video/mp4" };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const problems = [];
function check(name, ok, detail) { console.log((ok ? "ok   " : "FALHA ") + name + (ok || !detail ? "" : ": " + detail)); if (!ok) { problems.push(name); } }

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-served-"));
  const artifact = path.join(tmp, "site");
  execFileSync(process.execPath, [path.join(__dirname, "web_release_build.js"), artifact]);
  let previous = repository;
  if (baseRef) {
    previous = path.join(tmp, "anterior"); fs.mkdirSync(previous);
    execFileSync("tar", ["-x", "-C", previous], { input: execFileSync("git", ["-C", repository, "archive", "--format=tar", baseRef, "index.html", "prototype"], { maxBuffer: 256 * 1024 * 1024 }) });
  }
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=127.0.0.1"], { stdio: "ignore" });
  const host = { root: artifact, stale: "", missing: [] };
  const server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (request, response) => {
    let asked = decodeURIComponent(request.url.split("?")[0]);
    if (asked === "/vazio") { response.writeHead(200, { "content-type": "text/html" }); return response.end("<p>vazio</p>"); }
    if (!asked.startsWith(MOUNT)) { response.writeHead(404); return response.end(); }
    if (asked.endsWith("/")) { asked += "index.html"; }
    const relative = asked.slice(MOUNT.length);
    const file = path.join(host.root, relative);
    if (!file.startsWith(host.root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { host.missing.push(relative); response.writeHead(404); return response.end("404"); }
    response.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream", "cache-control": "no-cache" });
    if (relative === host.stale) { return response.end(Buffer.concat([fs.readFileSync(file), Buffer.from("\nwindow.mixedDeploy=true;\n")])); }
    fs.createReadStream(file).pipe(response);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = "https://127.0.0.1:" + server.address().port, base = origin + MOUNT, app = base + "prototype/";
  const browser = await launchOffline(chromium, { args: ["--ignore-certificate-errors", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] }, { routes: false });
  const errors = [];
  async function device() {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "pt-BR", serviceWorkers: "allow" });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    return { context, page };
  }
  const state = (page) => page.evaluate(() => {
    const root = document.getElementById("screen-root");
    const text = (root ? root.innerText : document.body.innerText).replace(/\s+/g, " ").trim();
    return { url: location.href, hashed: Boolean(document.querySelector("script[data-integrity]")), mixed: Boolean(window.mixedDeploy), title: document.title,
      ok: Boolean(text) && !window.vitrineLoadFailed && !window.vitrineSignupLoadFailed && !/Algo deu errado|Atualização incompleta|Sem conexão|404/.test(document.title + " " + text), text: text.slice(0, 80) };
  });
  /* Espera cada carga terminar, inclusive a que vem depois do redirecionamento da raiz: recarregar no meio aborta os
     arquivos da carga anterior e parece falha do app. */
  async function settle(page) { await page.waitForURL((url) => url.pathname.startsWith(MOUNT + "prototype/")).catch(() => {}); await page.waitForLoadState("load").catch(() => {}); await sleep(1500); }
  /* Cada carga é conferida, sem repetir: recarregar depois de uma falha esconderia a falha. */
  const loadFailed = (page) => page.evaluate(() => Boolean(window.vitrineLoadFailed));
  async function open(page, address) {
    await page.goto(base + address).catch(() => {}); await settle(page);
    const first = await state(page), firstFailed = await loadFailed(page);
    await page.reload().catch(() => {}); await settle(page);
    const result = await state(page);
    if (firstFailed || !first.ok) { return Object.assign({}, result, { ok: false, recarregouBem: result.ok, primeiroTitulo: first.title, primeiraCarga: first.title + " | " + first.text }); }
    return result;
  }
  async function controlled(page) { check("carga que instala o modo sem internet abre", !(await loadFailed(page))); await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }); await sleep(1500); }
  async function identity(page) {
    await page.goto(app); await sleep(1000);
    check("carga da conferência de identidade abre", !(await loadFailed(page)));
    const session = await page.context().newCDPSession(page);
    const manifest = await session.send("Page.getAppManifest");
    const parsed = JSON.parse(manifest.data);
    const registration = await page.evaluate(async () => ((await navigator.serviceWorker.getRegistration()) || {}).scope);
    const id = await session.send("Page.getAppId").catch(() => ({}));
    return { start: new URL(parsed.start_url, manifest.url).pathname, scope: new URL(parsed.scope, manifest.url).pathname,
      appId: id.appId ? new URL(id.appId).pathname : "(não informado)", worker: registration ? new URL(registration).pathname : "" };
  }
  /* O folheto é independente do app: conferir que o que sai é byte a byte o do repositório, e que o HTML mostra o QR. */
  async function handout(page, label, source = repository) {
    await page.goto(base + "folheto/folheto.html").catch(() => {}); await sleep(500);
    check(label + ": folheto HTML abre com o QR", await page.evaluate(() => Array.from(document.images).some((image) => /qr-vitrine\.svg$/.test(image.src) && image.naturalWidth > 0)));
    for (const name of ["folheto.html", "qr-vitrine.svg", "qr-vitrine.png", "folheto.pdf"]) {
      const served = await page.evaluate(async (address) => { const response = await fetch(address, { cache: "no-store" });
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await response.arrayBuffer()));
        return response.ok ? Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("") : String(response.status); }, base + "folheto/" + name);
      const expected = createHash("sha256").update(fs.readFileSync(path.join(source, "folheto", name))).digest("hex");
      check(label + ": " + name + " sai igual ao da versão no ar", served === expected, served);
    }
  }
  const caches = (page) => page.evaluate(async () => (await window.caches.keys()).sort());
  const LEGACY = [["endereço da raiz com consulta e rota", "?utm=folheto#/loja/" + STORE, "prototype/?utm=folheto#/loja/" + STORE],
    ["link antigo da loja", "prototype/#/loja/" + STORE, ""], ["QR antigo da mesa", "prototype/#/mesa/" + STORE + "/7", ""],
    ["index.html direto com farmácias", "prototype/index.html#/farmacias", ""]];
  async function legacyLinks(page, label, hashed) {
    for (const [name, address, expected] of LEGACY) {
      const result = await open(page, address);
      check(label + ": " + name, result.ok && result.url === base + (expected || address) && result.hashed === hashed, JSON.stringify(result));
    }
  }

  /* 1. Instalação nova no site gerado. */
  let { context, page } = await device();
  await page.goto(app); await controlled(page);
  await legacyLinks(page, "instalação nova", true);
  const invite = await open(page, "prototype/cadastro.html?servidor=1");
  check("instalação nova: convite do lojista abre no mesmo endereço", invite.ok && invite.url === app + "cadastro.html?servidor=1" && !/Sem conexão|Atualização incompleta|Não deu para abrir/.test(invite.title + invite.text), JSON.stringify(invite));
  const now = await identity(page);
  check("escopo, início e worker ficam em " + MOUNT + "prototype/", now.scope === MOUNT + "prototype/" && now.worker === MOUNT + "prototype/" && now.start === MOUNT + "prototype/index.html", JSON.stringify(now));
  await handout(page, "instalação nova");
  check("nenhum arquivo faltou no site gerado", host.missing.length === 0, host.missing.join(", "));
  await context.close();

  /* 2. Primeira visita com um arquivo de outro deploy: o navegador recusa. */
  ({ context, page } = await device());
  host.stale = "prototype/src/server_send_state.js";
  await page.goto(app); await sleep(1500);
  const mixed = await state(page);
  check("primeira visita misturada: arquivo recusado, só o aviso", !mixed.mixed && !mixed.ok, JSON.stringify(mixed));
  host.stale = "";
  await context.close();

  /* 3. Quem já usa a versão anterior. */
  ({ context, page } = await device());
  host.root = previous;
  await page.goto(app); await controlled(page);
  const before = await identity(page);
  await legacyLinks(page, "versão anterior", !baseRef);
  await page.evaluate(async () => { await window.caches.open("outro-app-na-mesma-origem"); });
  host.root = artifact; host.missing = [];
  const swapped = await open(page, "prototype/"); await sleep(2500);
  check("troca: a primeira abertura mostra o app", swapped.ok, JSON.stringify(swapped));
  await legacyLinks(page, "depois da troca", true);
  const after = await identity(page);
  /* Sem App ID informado pelo navegador, só início, escopo e worker foram medidos: dizer isso, não "identidade igual". */
  const measured = before.appId !== "(não informado)" && after.appId !== "(não informado)";
  check("troca: início, escopo" + (measured ? ", App ID" : "") + " e worker do app instalado não mudam", JSON.stringify(before) === JSON.stringify(after), JSON.stringify([before, after]));
  console.log("     App ID: " + (measured ? before.appId + " antes, " + after.appId + " depois" : "NÃO MEDIDO (o navegador não informou); conferir no host e no aparelho"));
  const keys = await caches(page);
  check("troca: fica só o cache novo da Vitrine e o de outro app é preservado", JSON.stringify(keys) === JSON.stringify(["outro-app-na-mesma-origem", "vitrine-offline-v3"]), keys.join(", "));
  await context.setOffline(true);
  server.closeAllConnections();
  host.root = path.join(tmp, "fora-do-ar");
  for (const address of ["prototype/#/loja/" + STORE, "prototype/#/mesa/" + STORE + "/7"]) {
    const offline = await open(page, address);
    check("sem rede depois da troca: " + address, offline.ok && offline.hashed, JSON.stringify(offline));
  }
  await context.setOffline(false);

  /* 4. Volta para a versão anterior e ida de novo. Com --base, a volta usa o pacote de rollback_build.js, que não apaga o
     cache de outros sites; reverter os arquivos como estão apagaria. */
  let back = previous;
  if (baseRef) {
    back = path.join(tmp, "volta");
    execFileSync(process.execPath, [path.join(__dirname, "rollback_build.js"), baseRef, back]);
  }
  host.root = back; host.missing = [];
  const firstBack = await open(page, "prototype/"); await sleep(2500);
  /* Na volta vale "app, ou o aviso de atualização incompleta uma vez e depois o app": o worker novo, ainda no controle,
     recusa o HTML antigo. Qualquer outra falha reprova. */
  check("volta: app, ou o aviso claro uma vez e depois o app", firstBack.ok || (firstBack.recarregouBem && /^Atualização incompleta/.test(firstBack.primeiroTitulo)), JSON.stringify(firstBack));
  console.log("     volta, primeira abertura: " + (firstBack.ok ? "app" : "aviso uma vez; depois o app"));
  await legacyLinks(page, "depois da volta", !baseRef);
  const keptKeys = await caches(page);
  console.log("     caches depois da volta: " + keptKeys.join(", "));
  /* Com --base, a volta devolve o folheto da versão publicada, que não é o mesmo desta árvore. */
  await handout(page, "depois da volta", baseRef ? back : repository);
  if (baseRef) { check("volta: o cache de outro site na mesma origem continua lá e o da versão nova sai", keptKeys.includes("outro-app-na-mesma-origem") && !keptKeys.includes("vitrine-offline-v3"), keptKeys.join(", ")); }
  host.root = artifact;
  const again = await open(page, "prototype/"); await sleep(2500);
  check("ida de novo: a primeira abertura mostra o app", again.ok, JSON.stringify(again));
  await legacyLinks(page, "ida de novo", true);
  await handout(page, "ida de novo");
  await context.close();

  check("nenhum erro de página", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close(); server.close(); fs.rmSync(tmp, { recursive: true, force: true });
  if (problems.length) { console.log("FALHOU (" + problems.length + ")"); process.exit(1); }
  console.log("Site gerado: mesmos endereços e identidade do app, troca e volta funcionam.");
}
main().catch((error) => { console.error(error); process.exit(2); });
