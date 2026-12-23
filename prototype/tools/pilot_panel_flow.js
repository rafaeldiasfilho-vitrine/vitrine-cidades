"use strict";
/* Painel no piloto P1 com pedidos antigos guardados: só consulta, sem botão que finge agir, e nada é gravado ou apagado.
   Os pedidos são criados numa cópia de demonstração (piloto desligado) e levados para o app do piloto.
   Uso, dentro de prototype/:  node tools/pilot_panel_flow.js [pasta-do-app] [pasta-de-capturas] */
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const { serveApp } = require("./pilot_server");
const { makeDemoCopy } = require("./demo_copy");

const appFolder = path.resolve(process.argv[2] || path.join(__dirname, ".."));
const shotFolder = process.argv[3] ? path.resolve(process.argv[3]) : "";
if (shotFolder) { fs.mkdirSync(shotFolder, { recursive: true }); }
const TREVO = "lanchonete-do-trevo-demo";
const failures = [];
function check(ok, label, detail) { if (!ok) { failures.push(label + (detail ? " — " + detail : "")); } console.log((ok ? "ok    " : "FALHA ") + label + (ok || !detail ? "" : " — " + detail)); }
const STORED = () => Object.keys(localStorage).sort().map((key) => [key, localStorage.getItem(key)]);

async function createOldOrders(browser) {
  const work = makeDemoCopy();
  const { server, origin } = await serveApp(work);
  const page = await browser.newPage({ serviceWorkers: "block" });
  await page.route("**/*", (route) => (route.request().url().startsWith(origin) ? route.continue() : route.abort()));
  await page.goto(origin + "/");
  const stored = await page.evaluate((slug) => {
    const business = findDemoBusinessBySlug(slug);
    const order = buildAppOrderFromStep({ businessSlug: slug, businessName: business.businessName, deliveryMode: "pickup", paymentMethodName: "Pix",
      items: [{ productSlug: "x-salada", productName: "X-salada", quantity: 1, unitPriceCents: 1800, selectedAddons: [] }], itemsTotalCents: 1800, totalCents: 1800 },
      { customerName: "Cliente Fictício" }, Date.now(), "AB12");
    saveAppOrder(order.appOrder);
    const table = buildTableOrder(business, 7, [{ productSlug: "x-salada", quantity: 1, selectedAddons: [] }], "", Date.now(), "CDEF");
    saveTableOrder(table.tableOrder);
    return Object.entries(localStorage);
  }, TREVO);
  await page.close();
  server.close();
  fs.rmSync(work, { recursive: true, force: true });
  return stored;
}

(async () => {
  const browser = await chromium.launch();
  const oldData = await createOldOrders(browser);
  check(oldData.some(([key]) => /app-orders/.test(key)) && oldData.some(([key]) => /table-orders/.test(key)), "pedidos antigos fictícios criados na cópia de demonstração");
  const { server, origin } = await serveApp(appFolder);
  for (const width of [390, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 800 }, serviceWorkers: "block", locale: "pt-BR", reducedMotion: "reduce" });
    await context.addInitScript((entries) => {
      if (!sessionStorage.getItem("seeded-by-test")) { entries.forEach(([key, value]) => localStorage.setItem(key, value)); sessionStorage.setItem("seeded-by-test", "1"); }
    }, oldData);
    await context.route("**/*", (route) => (route.request().url().startsWith(origin) ? route.continue() : route.abort()));
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "/#/dono/" + TREVO);
    await page.waitForTimeout(500);
    const before = await page.evaluate(STORED);
    const view = await page.evaluate(() => ({
      text: document.getElementById("screen-root").innerText,
      inboxButtons: document.querySelectorAll("#owner-inbox button, #owner-inbox a, #owner-tables button, #owner-tables a").length,
      inbox: (document.getElementById("owner-inbox") || {}).innerText || "",
      tables: (document.getElementById("owner-tables") || {}).innerText || "",
      clear: Boolean(document.getElementById("owner-clear-tests"))
    }));
    const at = width + " painel: ";
    check(/AB12/.test(view.inbox) && /Só para consulta/.test(view.inbox), at + "pedido antigo visível e rotulado");
    check(/antigos/i.test(view.tables) && /Só para consulta/.test(view.tables), at + "pedido de mesa antigo rotulado");
    check(/Não concluído/.test(view.inbox) && !/\bNovo\b/.test(view.inbox), at + "pedido antigo não aparece como novo");
    check(view.inboxButtons === 0, at + "sem botão ou link nos pedidos antigos", String(view.inboxButtons));
    check(!view.clear, at + "sem 'Apagar meus testes'");
    check(!/Abrir tela do garçom|QR da mesa|Faça um pedido|Quando chegar/i.test(view.text), at + "sem convite a pedir, garçom ou QR de mesa");
    if (shotFolder) { await page.screenshot({ path: path.join(shotFolder, width + "-dono-pedidos-antigos.png") }); }
    check(JSON.stringify(await page.evaluate(STORED)) === JSON.stringify(before) && oldData.every(([key, value]) => before.some(([k, v]) => k === key && v === value)), at + "armazenamento igual, byte a byte");
    await page.goto(origin + "/#/painel");
    await page.waitForTimeout(400);
    const panel = await page.evaluate(() => document.getElementById("screen-root").innerText);
    check(/não recebe nem envia pedidos/.test(panel) && !/Os pedidos chegam no WhatsApp|sem receber pedido/.test(panel), width + " #/painel: exemplo rotulado, sem promessa de pedido");
    if (shotFolder) { await page.locator("#panel-sample-orders").scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(shotFolder, width + "-painel-exemplo.png") }); }
    check(errors.length === 0, width + " sem erro de página", errors.join("; "));
    await context.close();
  }
  await browser.close();
  server.close();
  console.log(failures.length ? failures.length + " falha(s)" : "tudo certo");
  process.exit(failures.length ? 1 : 0);
})();
