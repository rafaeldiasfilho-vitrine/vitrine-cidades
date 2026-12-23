"use strict";
/* Aceite do piloto P1 pelo caminho do usuário, a 390 e 1280, com a rede externa bloqueada.
   Uso, dentro de prototype/:  node tools/pilot_flow.js [pasta-do-app] [pasta-de-capturas]
   Sai com 1 se algum item falhar. Nada é enviado: saídas só abrem o aviso e são canceladas. */
const { chromium } = require("playwright");
const { serveApp } = require("./pilot_server");
const fs = require("node:fs");
const path = require("node:path");

const appFolder = path.resolve(process.argv[2] || path.join(__dirname, ".."));
const shotFolder = process.argv[3] ? path.resolve(process.argv[3]) : "";
if (shotFolder) { fs.mkdirSync(shotFolder, { recursive: true }); }
const TREVO = "lanchonete-do-trevo-demo";
/* Old bag as a phone that used the previous version would have it. It must come out byte for byte. */
const OLD_BAG_KEY = "vitrine_demo_cart_v1";
const OLD_BAG = JSON.stringify({ businessCarts: [{ businessSlug: TREVO, items: [{ productSlug: "x-salada", productName: "X-salada", unitPriceCents: 1800, quantity: 2, selectedAddons: [], noteText: "" }] }] });
const BLOCKED = /#\/(carrinho|cart|enviar|pedido|meus-pedidos|mesa|garcom|cartoes)/;

const failures = [];
function check(ok, label) { if (!ok) { failures.push(label); } }

function readScreen() {
  const visible = (element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
  const controls = [...document.querySelectorAll("a, button")].filter(visible).map((element) => (element.textContent || "").replace(/\s+/g, " ").trim());
  return {
    orderControls: controls.filter((label) => /^(pedir|adicionar|comprar|reservar|quero|perguntar|enviar)(\s|$)|sacola|pedir pelo|pedir de novo/i.test(label)),
    promises: document.body.innerText.split("\n").filter((line) => /(^|\s)(pedir|peça)(\s|[.,!?]|$)|mont[ae] o pedido|pedido pelo|fazer pedido|sacola|esgotado|abertos? agora|ABERT[OA]|FECHADO|guarda para você|retire até/.test(line) && !/não faz pedido/i.test(line) && !(location.hash === "#/privacidade" && /sacola/i.test(line))),
    sideScroll: document.documentElement.scrollWidth > window.innerWidth,
    title: (document.querySelector("#screen-root h1") || {}).textContent || ""
  };
}

async function run() {
  const { server, origin } = await serveApp(appFolder);
  const browser = await chromium.launch();
  let routeCount = 0, exitCount = 0;
  for (const width of [390, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 800 }, serviceWorkers: "block", locale: "pt-BR", reducedMotion: "reduce" });
    /* Seeds the old bag once, then records every write made by the app. */
    await context.addInitScript(({ key, value }) => {
      if (!window.sessionStorage.getItem("seeded-by-test")) { window.localStorage.setItem(key, value); window.sessionStorage.setItem("seeded-by-test", "1"); }
      const log = (entry) => { const seen = JSON.parse(window.name || "[]"); seen.push(entry); window.name = JSON.stringify(seen); };
      ["setItem", "removeItem"].forEach((name) => {
        const original = Storage.prototype[name];
        Storage.prototype[name] = function (...args) { log(name + ":" + args[0]); return original.apply(this, args); };
      });
    }, { key: OLD_BAG_KEY, value: OLD_BAG });
    const external = [], popups = [], errors = [];
    await context.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith(origin)) { return route.continue(); }
      if (!/fonts\.(googleapis|gstatic)\.com/.test(url)) { external.push(url); }
      return route.abort();
    });
    const page = await context.newPage();
    context.on("page", (other) => popups.push(other.url()));
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "/");
    await page.evaluate(() => { window.name = "[]"; });
    const slugs = await page.evaluate(() => getAllDemoBusinesses().map((business) => business.businessSlug));
    const routes = ["#/", "#/buscar", "#/buscar/x", "#/farmacias", "#/divulgar", "#/ajuda", "#/privacidade", "#/minhas-lojas",
      "#/categoria/lanchonetes", "#/categoria/farmacias", "#/categoria/saloes", "#/categoria/oficinas", "#/categoria/engenharia", "#/loja/nao-existe", ...slugs.map((slug) => "#/loja/" + slug),
      "#/loja/" + TREVO + "/x-salada", "#/carrinho", "#/cart", "#/enviar", "#/pedido-gerado", "#/pedido-gerado/" + TREVO, "#/pedido/ABC123",
      "#/meus-pedidos", "#/mesa/" + TREVO + "/7", "#/mesa/nao-existe/1", "#/garcom/" + TREVO, "#/cartoes", "#/apresentacao"];
    for (const hash of routes) {
      routeCount += 1;
      await page.goto(origin + "/?demo=1&piloto=0" + hash);
      await page.waitForTimeout(150);
      const view = await page.evaluate(readScreen);
      const at = width + " " + hash + ": ";
      check(view.orderControls.length === 0, at + "controle de pedido " + JSON.stringify(view.orderControls.slice(0, 4)));
      check(view.promises.length === 0, at + "texto " + JSON.stringify(view.promises.slice(0, 3)));
      check(!view.sideScroll, at + "rolagem lateral");
      const notices = await page.evaluate(() => ({
        allInvented: [...document.querySelectorAll(".site-footer-legal, .backdrop-caption, #screen-root .demo-footer-note")].map((note) => note.textContent).filter((text) => /telefones (são )?(fictícios|inventados)/.test(text) && !/RD Engenharia/.test(text)),
        dutyLabel: (document.querySelector(".duty-banner-compact .duty-banner-label") || {}).textContent || ""
      }));
      check(notices.allInvented.length === 0, at + "aviso diz que todo telefone é fictício " + JSON.stringify(notices.allInvented.slice(0, 1)));
      if (notices.dutyLabel) { check(/fictício/.test(notices.dutyLabel), at + "plantão de demonstração sem aviso no cartão"); }
      if (BLOCKED.test(hash)) { check(view.title === "Não disponível nesta versão", at + "rota não bloqueada, título " + view.title); }
      if (shotFolder && ["#/", "#/farmacias", "#/divulgar", "#/carrinho", "#/loja/" + TREVO, "#/loja/farmacia-central-demo", "#/mesa/" + TREVO + "/7"].concat(slugs.filter((slug) => slug.includes("rd") || slug.includes("toninho")).map((slug) => "#/loja/" + slug)).includes(hash)) {
        await page.screenshot({ path: path.join(shotFolder, width + hash.replace(/[#/]+/g, "-").replace(/-$/, "") + ".png") });
      }
      /* Every link that leaves the app asks first; cancel, so nothing is opened. */
      const exits = await page.$$('#screen-root a[href^="http"]:visible, #screen-root a[href^="tel:"]:visible');
      let tried = 0;
      for (const exit of exits) {
        if (tried >= 4 || await exit.evaluate((element) => element.href.startsWith(location.origin + "/"))) { continue; }
        tried += 1;
        const target = await exit.evaluate((element) => element.href.slice(0, 40));
        await exit.click({ timeout: 3000 }).catch(() => {});
        const asked = await page.$("#pilot-exit-title");
        check(Boolean(asked), at + "saída sem aviso " + target);
        if (asked) {
          exitCount += 1;
          if (shotFolder && exitCount === 1) { await page.screenshot({ path: path.join(shotFolder, "aviso-saida-" + width + ".png") }); }
          await page.click("#pilot-exit-cancel");
        }
      }
    }
    /* Menu path: the photo still opens big, with no order button; the row does nothing. */
    await page.goto(origin + "/#/loja/" + TREVO);
    const zoom = await page.$("[data-zoom-product-slug]:visible");
    if (zoom) {
      await zoom.click();
      await page.waitForTimeout(600);
      check(!(await page.$(".spotlight-order:visible")), width + " foto ampliada tem botão de pedido");
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
    }
    const row = await page.$(".menu-product-row:visible");
    if (row) { await row.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(300); check(!(await page.$("#sheet-add-button")), width + " linha do cardápio abre a folha de pedido"); }
    const writes = await page.evaluate(() => JSON.parse(window.name || "[]"));
    /* Low level: even called directly, the old functions change no stored order. */
    await page.evaluate((slug) => {
      addProductToCurrentCart(slug, findDemoBusinessBySlug(slug).menuSections[0].products[0], 1, [], "");
      clearCurrentCartState();
    }, TREVO);
    const after = await page.evaluate(() => ({ local: { ...window.localStorage }, session: Object.keys(window.sessionStorage) }));
    check(after.local[OLD_BAG_KEY] === OLD_BAG, width + " sacola antiga mudou");
    check(writes.length === 0, width + " gravações: " + JSON.stringify([...new Set(writes)].slice(0, 8)));
    check(Object.keys(after.local).join(",") === OLD_BAG_KEY, width + " chaves no aparelho: " + Object.keys(after.local).join(","));
    check(external.length === 0, width + " requisição externa: " + external.slice(0, 3).join(" "));
    check(popups.length === 0, width + " janela nova aberta");
    check(errors.length === 0, width + " erro de página: " + errors.slice(0, 3).join(" | "));
    await context.close();
  }
  await browser.close();
  server.close();
  console.log("rotas visitadas: " + routeCount + " · saídas com aviso: " + exitCount + " · falhas: " + failures.length);
  failures.forEach((failure) => console.log("FALHA " + failure));
  process.exit(failures.length ? 1 : 0);
}
run().catch((error) => { console.error(error); process.exit(2); });
