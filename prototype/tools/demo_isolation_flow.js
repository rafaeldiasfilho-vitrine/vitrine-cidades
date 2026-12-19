"use strict";
/* Isolamento das demos (carteira, mesa, garçom) no navegador: dois navegadores limpos a 390 px abrem as rotas diretas,
   recarregam, olham atalhos e o painel do dono, e tentam #/apresentacao. Só leitura: nenhum pedido é feito.
   Uso, dentro de prototype/:  node tools/demo_isolation_flow.js --url https://127.0.0.1:8443/ [--saida arquivo.json] [--esperar piloto]
   A --url precisa ser https (o service worker só registra em https) e terminar em "/". Com --esperar piloto, sai com
   código 1 se qualquer demo aparecer. Precisa do Playwright. */
const fs = require("node:fs");
const { chromium, devices } = require("playwright");

const commandArgs = process.argv.slice(2);
function readArgValue(name, fallbackValue) { const index = commandArgs.indexOf(name); return index >= 0 && commandArgs[index + 1] ? commandArgs[index + 1] : fallbackValue; }
const baseUrl = readArgValue("--url", "");
const outputFile = readArgValue("--saida", "");
const expectPilot = readArgValue("--esperar", "") === "piloto";
if (!/^https:\/\/.+\/$/.test(baseUrl)) { console.error("Use --url https://.../ (termina em barra)."); process.exit(2); }

const STORE = "lanchonete-do-trevo-demo";
const DIRECT_ROUTES = [
  { name: "carteira", hash: "#/cartoes" },
  { name: "mesa 7 (endereço histórico do #73)", hash: "#/mesa/" + STORE + "/7" },
  { name: "mesa 4", hash: "#/mesa/" + STORE + "/4" },
  { name: "mesa de loja que não existe", hash: "#/mesa/loja-que-nao-existe/3" },
  { name: "garçom", hash: "#/garcom/" + STORE },
  { name: "#/apresentacao", hash: "#/apresentacao" }
];

async function readScreen(page) {
  return page.evaluate(() => {
    const text = document.body.innerText || "";
    const exitLink = document.querySelector(".empty-state-action");
    return {
      title: (document.querySelector("h1") || {}).textContent || "",
      offersAction: Boolean(document.querySelector("#table-send, [data-table-change], [data-table-call], [data-waiter-action]")),
      showsRecebido: /Recebido|já foi avisado|Garçom chamado|Conta pedida/.test(text),
      unavailableMessage: /Este QR ainda não faz pedidos|não está disponível/.test(text),
      exitLink: exitLink ? { label: exitLink.textContent.trim(), href: exitLink.getAttribute("href") } : null,
      hasWalletCards: Boolean(document.querySelector(".wallet-card, .wallet-cards, [class*='wallet-']")),
      hasTableMenu: Boolean(document.querySelector("#table-menu")),
      hasWaiterQueue: Boolean(document.querySelector(".waiter-map, .waiter-ticket"))
    };
  });
}

async function readShortcuts(page) {
  return page.evaluate(() => [...document.querySelectorAll("a")]
    .filter((link) => /#\/(cartoes|mesa|garcom)/.test(link.getAttribute("href") || ""))
    .map((link) => ({ href: link.getAttribute("href"), text: link.textContent.trim(), visible: link.getClientRects().length > 0 && getComputedStyle(link).visibility !== "hidden" })));
}

async function runBrowser(browser, label) {
  const context = await browser.newContext({ ...devices["iPhone 13"], locale: "pt-BR", timezoneId: "America/Sao_Paulo", ignoreHTTPSErrors: true });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (pageError) => pageErrors.push(pageError.message));
  const result = { label, direct: [], reloaded: [], shortcutsHome: null, shortcutsHomeDesktop: null, ownerCard: null, apresentacao: null, pageErrors };

  await page.goto(baseUrl); await page.waitForSelector(".storefront");
  result.shortcutsHome = await readShortcuts(page);
  for (const route of DIRECT_ROUTES) {
    await page.goto(baseUrl + route.hash); await page.waitForTimeout(250);
    result.direct.push({ route: route.name, hash: route.hash, ...(await readScreen(page)) });
    await page.reload(); await page.waitForTimeout(250);
    result.reloaded.push({ route: route.name, hash: route.hash, ...(await readScreen(page)) });
  }
  await page.goto(baseUrl + "#/dono/" + STORE); await page.waitForTimeout(400);
  result.ownerCard = await page.evaluate(() => ({
    hasTablesCard: Boolean(document.getElementById("owner-tables")), hasQr: Boolean(document.querySelector(".owner-table-qr")),
    hasWaiterLink: [...document.querySelectorAll("a")].some((link) => /#\/garcom/.test(link.getAttribute("href") || "")), dashboardOpen: Boolean(document.querySelector(".owner-card"))
  }));

  const keysBefore = await page.evaluate(() => Object.keys(localStorage).sort());
  await page.goto(baseUrl + "#/apresentacao"); await page.waitForTimeout(250);
  const keysAfter = await page.evaluate(() => Object.keys(localStorage).sort());
  await page.goto(baseUrl + "#/mesa/" + STORE + "/7"); await page.waitForTimeout(250);
  const mesaAfter = await readScreen(page);
  result.apresentacao = { storageKeysChanged: JSON.stringify(keysBefore) !== JSON.stringify(keysAfter), mesaStillOffersAction: mesaAfter.offersAction, mesaUnavailable: mesaAfter.unavailableMessage };
  await context.close();

  const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo", ignoreHTTPSErrors: true });
  const desktopPage = await desktop.newPage();
  await desktopPage.goto(baseUrl); await desktopPage.waitForSelector(".storefront");
  result.shortcutsHomeDesktop = await readShortcuts(desktopPage);
  await desktop.close();
  return result;
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const runs = [await runBrowser(browser, "navegador A (limpo)"), await runBrowser(browser, "navegador B (limpo)")];
  await browser.close();
  if (outputFile) { fs.writeFileSync(outputFile, JSON.stringify(runs, null, 2)); }
  const problems = [];
  for (const run of runs) {
    for (const screenRead of run.direct.concat(run.reloaded)) {
      if (screenRead.offersAction || screenRead.showsRecebido || screenRead.hasTableMenu || screenRead.hasWaiterQueue || screenRead.hasWalletCards) { problems.push(run.label + ": " + screenRead.hash + " mostra demo"); }
    }
    for (const shortcut of run.shortcutsHome.concat(run.shortcutsHomeDesktop)) { if (shortcut.visible) { problems.push(run.label + ": atalho visível " + shortcut.href); } }
    if (run.ownerCard.hasTablesCard || run.ownerCard.hasQr || run.ownerCard.hasWaiterLink) { problems.push(run.label + ": painel do dono mostra mesa/QR/garçom"); }
    if (run.apresentacao.storageKeysChanged || run.apresentacao.mesaStillOffersAction) { problems.push(run.label + ": #/apresentacao mudou algo"); }
    if (run.pageErrors.length) { problems.push(run.label + ": erro de página " + run.pageErrors[0]); }
  }
  console.log(JSON.stringify(runs.map((run) => ({
    label: run.label,
    direct: run.direct.map((s) => [s.hash, s.offersAction ? "OFERECE AÇÃO" : "sem ação", s.unavailableMessage ? "indisponível" : "(sem aviso de indisponível)", s.exitLink ? s.exitLink.label + " → " + s.exitLink.href : "sem saída"]),
    shortcutsHomeVisible: run.shortcutsHome.filter((s) => s.visible).map((s) => s.href), shortcutsDesktopVisible: run.shortcutsHomeDesktop.filter((s) => s.visible).map((s) => s.href),
    ownerCard: run.ownerCard, apresentacao: run.apresentacao, pageErrors: run.pageErrors
  })), null, 1));
  if (expectPilot) { console.log(problems.length ? "FALHOU:\n- " + problems.join("\n- ") : "Piloto isolado: nenhuma demo apareceu."); process.exit(problems.length ? 1 : 0); }
})().catch((flowError) => { console.error(flowError); process.exit(1); });
