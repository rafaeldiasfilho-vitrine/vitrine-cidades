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
const STORE_NAME = "Lanchonete do Trevo";
const MESA_NOTICE = "Este QR ainda não faz pedidos. Chame o garçom ou peça no balcão.";
/* Os QRs de mesa conhecidos: mesa 7 (painel do #73) e mesa 4 (diagnóstico da develop), mais uma loja que não existe. */
const MESA_CHECKS = [
  { name: "mesa 7", hash: "#/mesa/" + STORE + "/7", expectLabel: "Ver o cardápio da loja", expectHref: "#/loja/" + STORE, expectLanding: "loja" },
  { name: "mesa 4", hash: "#/mesa/" + STORE + "/4", expectLabel: "Ver o cardápio da loja", expectHref: "#/loja/" + STORE, expectLanding: "loja" },
  { name: "loja que não existe", hash: "#/mesa/loja-que-nao-existe/3", expectLabel: "Ver comércios", expectHref: "#/", expectLanding: "comercios" }
];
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

async function readMesaNotice(page) {
  return page.evaluate(() => {
    const normalized = (document.body.innerText || "").replace(/\s+/g, " ");
    const exitLink = document.querySelector(".empty-state-action");
    const emptyState = document.querySelector(".empty-state");
    return {
      noticeText: emptyState ? emptyState.innerText.replace(/\s+/g, " ").trim() : "",
      noticeVisible: Boolean(emptyState) && emptyState.getClientRects().length > 0,
      pageHasNotice: normalized.includes("Este QR ainda não faz pedidos. Chame o garçom ou peça no balcão."),
      offersAction: Boolean(document.querySelector("#table-send, [data-table-change], [data-table-call], [data-waiter-action], #table-menu")) || /Recebido|já foi avisado|Garçom chamado|Conta pedida|Pedir para a mesa/.test(normalized),
      exitLink: exitLink ? { label: exitLink.textContent.trim(), href: exitLink.getAttribute("href") } : null
    };
  });
}

async function readLanding(page) {
  return page.evaluate(() => ({
    hash: window.location.hash, title: (document.querySelector("h1") || {}).textContent || "",
    hasMenu: document.querySelectorAll(".menu-product-row").length > 0, hasStorefronts: document.querySelectorAll(".storefront").length > 0,
    hasMesaUi: Boolean(document.querySelector("#table-send, [data-table-change], [data-table-call], #table-menu")) || /mesa \d/i.test(document.body.innerText || "")
  }));
}

async function readShortcuts(page) {
  return page.evaluate(() => [...document.querySelectorAll("a")]
    .filter((link) => /#\/(cartoes|mesa|garcom)/.test(link.getAttribute("href") || ""))
    .map((link) => ({ href: link.getAttribute("href"), text: link.textContent.trim(), visible: link.getClientRects().length > 0 && getComputedStyle(link).visibility !== "hidden" })));
}

async function runBrowser(browser, label) {
  const context = await browser.newContext({ ...devices["iPhone 13"], locale: "pt-BR", timezoneId: "America/Sao_Paulo", ignoreHTTPSErrors: true });
  const blockedUrls = [];
  await context.route("**/*", (route) => { const url = route.request().url(); if (url.startsWith(baseUrl)) { route.continue(); } else { blockedUrls.push(url); route.abort(); } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (pageError) => pageErrors.push(pageError.message));
  const result = { label, direct: [], reloaded: [], shortcutsHome: null, shortcutsHomeDesktop: null, ownerCard: null, apresentacao: null, mesaChecks: [], blockedUrls, pageErrors };

  await page.goto(baseUrl); await page.waitForSelector(".storefront");
  result.shortcutsHome = await readShortcuts(page);
  for (const route of DIRECT_ROUTES) {
    await page.goto(baseUrl + route.hash); await page.waitForTimeout(250);
    result.direct.push({ route: route.name, hash: route.hash, ...(await readScreen(page)) });
    await page.reload(); await page.waitForTimeout(250);
    result.reloaded.push({ route: route.name, hash: route.hash, ...(await readScreen(page)) });
  }
  for (const mesaCheck of MESA_CHECKS) {
    for (const phase of ["abertura", "recarga"]) {
      await page.goto(baseUrl + "#/"); await page.waitForTimeout(150);
      await page.goto(baseUrl + mesaCheck.hash); await page.waitForTimeout(250);
      if (phase === "recarga") { await page.reload(); await page.waitForTimeout(300); }
      const before = await readMesaNotice(page);
      let landed = null;
      if (before.exitLink) { await page.click(".empty-state-action"); await page.waitForTimeout(400); landed = await readLanding(page); }
      result.mesaChecks.push({ name: mesaCheck.name, hash: mesaCheck.hash, phase, expectLabel: mesaCheck.expectLabel, expectHref: mesaCheck.expectHref, expectLanding: mesaCheck.expectLanding, ...before, landed });
    }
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
    for (const mesaCheck of run.mesaChecks) {
      const tag = run.label + ": " + mesaCheck.name + " (" + mesaCheck.phase + ")";
      if (!mesaCheck.noticeVisible || mesaCheck.noticeText.indexOf(MESA_NOTICE) === -1 || !mesaCheck.pageHasNotice) { problems.push(tag + ": falta o aviso visível \"" + MESA_NOTICE + "\" (leu: \"" + mesaCheck.noticeText + "\")"); }
      if (mesaCheck.offersAction) { problems.push(tag + ": oferece ação de mesa"); }
      if (!mesaCheck.exitLink || mesaCheck.exitLink.label !== mesaCheck.expectLabel || mesaCheck.exitLink.href !== mesaCheck.expectHref) { problems.push(tag + ": saída esperada \"" + mesaCheck.expectLabel + "\" → " + mesaCheck.expectHref + ", veio " + JSON.stringify(mesaCheck.exitLink)); }
      const landed = mesaCheck.landed;
      if (!landed) { problems.push(tag + ": sem toque na saída"); continue; }
      if (mesaCheck.expectLanding === "loja" && !(landed.hash === mesaCheck.expectHref && landed.title.indexOf(STORE_NAME) !== -1 && landed.hasMenu && !landed.hasMesaUi)) { problems.push(tag + ": o toque deveria abrir a fachada de " + STORE_NAME + " sem comanda, abriu " + JSON.stringify(landed)); }
      if (mesaCheck.expectLanding === "comercios" && !(landed.hash === "#/" || landed.hash === "") ) { problems.push(tag + ": o toque deveria abrir a lista de comércios, abriu " + JSON.stringify(landed)); }
      if (mesaCheck.expectLanding === "comercios" && (landed.hasMenu || landed.title.indexOf(STORE_NAME) !== -1 || landed.hasMesaUi)) { problems.push(tag + ": loja inexistente não pode levar a uma loja: " + JSON.stringify(landed)); }
    }
    if (run.blockedUrls.some((url) => /wa\.me|whatsapp/i.test(url))) { problems.push(run.label + ": tentou abrir WhatsApp"); }
    if (run.pageErrors.length) { problems.push(run.label + ": erro de página " + run.pageErrors[0]); }
  }
  console.log(JSON.stringify(runs.map((run) => ({
    label: run.label,
    direct: run.direct.map((s) => [s.hash, s.offersAction ? "OFERECE AÇÃO" : "sem ação", s.unavailableMessage ? "indisponível" : "(sem aviso de indisponível)", s.exitLink ? s.exitLink.label + " → " + s.exitLink.href : "sem saída"]),
    shortcutsHomeVisible: run.shortcutsHome.filter((s) => s.visible).map((s) => s.href), shortcutsDesktopVisible: run.shortcutsHomeDesktop.filter((s) => s.visible).map((s) => s.href),
    mesaChecks: run.mesaChecks.map((c) => [c.name, c.phase, c.pageHasNotice ? "aviso ok" : "SEM AVISO", c.offersAction ? "AÇÃO" : "sem ação", c.exitLink ? c.exitLink.label + " → " + c.exitLink.href : "sem saída", c.landed ? "chegou em " + c.landed.hash + " (" + c.landed.title + ")" : "sem toque"]),
    blockedExternalRequests: run.blockedUrls.length, ownerCard: run.ownerCard, apresentacao: run.apresentacao, pageErrors: run.pageErrors
  })), null, 1));
  if (expectPilot) { console.log(problems.length ? "FALHOU:\n- " + problems.join("\n- ") : "Piloto isolado: nenhuma demo apareceu."); process.exit(problems.length ? 1 : 0); }
})().catch((flowError) => { console.error(flowError); process.exit(1); });
