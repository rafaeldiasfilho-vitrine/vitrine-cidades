"use strict";
/* Turno noturno + exceção do dono salva pela tela e conferida depois da virada, com e sem recarregar a página.
   Loja fictícia (Lanchonete do Trevo com turno de quinta e sexta das 18h às 02h), nada é enviado e nenhuma rede é usada.
   Uso: NODE_PATH=$(npm root -g) node tools/overnight_reload_flow.js */
const { launchOffline } = require("./offline_browser.js");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium, devices } = require("playwright");

const SLUG = "lanchonete-do-trevo-demo";
const SOURCE = path.join(__dirname, "..");
const failures = [];
const check = (name, ok, detail) => { if (!ok) { failures.push(name + (detail ? " — " + detail : "")); } console.log((ok ? "ok   " : "FALHA ") + name + (ok || !detail ? "" : " — " + detail)); };

/* One copy of the prototype per store schedule, with the fictional Trevo's weekly hours replaced. */
function makeWork(weeklyHoursText) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-noturno-"));
  fs.cpSync(SOURCE, work, { recursive: true, filter: (from) => !/node_modules|\.git$/.test(from) });
  require("./presentation_copy.js").allowFilePresentation(work);
  const dataFile = path.join(work, "data", "demo_food_businesses_data.js");
  const data = fs.readFileSync(dataFile, "utf8");
  const hoursStart = data.indexOf("weeklyHours: {", data.indexOf('businessSlug: "' + SLUG + '"'));
  fs.writeFileSync(dataFile, data.slice(0, hoursStart) + "weeklyHours: " + weeklyHoursText + data.slice(data.indexOf("}", hoursStart) + 1));
  return work;
}
const NIGHTS = '{ sun: [], mon: [], tue: [], wed: [], thu: [["18:00", "02:00"]], fri: [["18:00", "02:00"]], sat: [["18:00", "23:00"]] }';
const THURSDAY_ONLY = '{ sun: [], mon: [], tue: [], wed: [], thu: [["18:00", "02:00"]], fri: [], sat: [] }';
const at = (iso) => new Date(iso);

async function measure(page) {
  await page.evaluate((slug) => { location.hash = "#/loja/" + slug; }, SLUG);
  await page.waitForSelector(".menu-product-row");
  await page.evaluate(() => { CURRENT_CART_STATE.items = []; });
  await page.locator(".menu-product-row").first().click();
  await page.waitForSelector(".product-sheet");
  await page.locator(".product-sheet .primary-button").click();
  await page.waitForTimeout(700);
  const facade = (await page.locator(".door-sign-title").first().innerText()).trim();
  const chip = await page.evaluate((slug) => getBusinessOpenStatusNow(findDemoBusinessBySlug(slug)).operating.chipText, SLUG);
  const nextOpening = await page.evaluate((slug) => checkBusinessAcceptsOrderToday(findDemoBusinessBySlug(slug), new Date()).nextOpeningLabel, SLUG);
  await page.evaluate(() => { location.hash = "#/carrinho"; });
  await page.waitForSelector("#checkout-name-input");
  const button = (await page.locator("#generate-order-button").innerText()).trim() + (await page.locator("#generate-order-button").isDisabled() ? " [bloqueado]" : "");
  const notice = (await page.locator(".cart-store-closed").first().innerText().catch(() => "")).replace(/\s+/g, " ");
  const reviewAllowed = await page.evaluate((slug) => requireAvailableStep({ businessSlug: slug, items: CURRENT_CART_STATE.items, status: "pending" }), SLUG);
  return { facade, chip, nextOpening, button, notice, reviewAllowed };
}

async function saveMark(page, work, kind, hoursText) {
  await page.goto("file://" + path.join(work, "index.html") + "#/painel");
  await page.waitForSelector("#closed-today-switch");
  await page.selectOption("#panel-business-select", SLUG).catch(() => {});
  await page.waitForSelector("#closed-today-switch");
  if (kind === "closed") { await page.locator("#closed-today-switch").check(); }
  if (kind === "hours") { await page.fill("#operating-open-input", hoursText[0]); await page.fill("#operating-close-input", hoursText[1]); await page.locator("#operating-hours-form button[type=submit]").click(); }
  if (kind === "recess") { await page.fill("#operating-vacation-input", "18122026"); await page.locator("#operating-vacation-form button[type=submit]").click(); }
  await page.waitForTimeout(400);
}

/* Each case: the store's week, what the owner saves in the panel and when, then where we look (instant, expected "accepts").
   Every look is taken with the page still open across the midnight and again after reloading it. */
const CASES = [
  { label: "sem exceção", week: NIGHTS, kind: null, savedAt: "2026-12-18T13:00:00Z", looks: [["sáb 00h01", "2026-12-19T03:01:00Z", true], ["sáb 18h", "2026-12-19T21:00:00Z", true]] },
  { label: "recesso até sexta", week: NIGHTS, kind: "recess", savedAt: "2026-12-18T13:00:00Z", looks: [["sáb 00h01", "2026-12-19T03:01:00Z", false], ["sáb 18h", "2026-12-19T21:00:00Z", true]] },
  { label: "fechado hoje na sexta", week: NIGHTS, kind: "closed", savedAt: "2026-12-18T13:00:00Z", looks: [["sáb 00h01", "2026-12-19T03:01:00Z", false], ["sáb 18h", "2026-12-19T21:00:00Z", true]] },
  { label: "horário especial 10h às 14h", week: NIGHTS, kind: "hours", hours: ["10:00", "14:00"], savedAt: "2026-12-18T13:00:00Z", looks: [["sáb 00h01", "2026-12-19T03:01:00Z", false], ["sáb 18h", "2026-12-19T21:00:00Z", true]] },
  { label: "horário especial 20h às 03h", week: NIGHTS, kind: "hours", hours: ["20:00", "03:00"], savedAt: "2026-12-18T13:00:00Z",
    looks: [["sáb 00h01", "2026-12-19T03:01:00Z", true], ["sáb 02h59", "2026-12-19T05:59:00Z", true], ["sáb 03h00", "2026-12-19T06:00:00Z", false], ["sáb 18h", "2026-12-19T21:00:00Z", true]] },
  { label: "quinta 18h–02h, fechado hoje na quinta", week: THURSDAY_ONLY, kind: "closed", savedAt: "2026-12-17T13:00:00Z", nextOpening: "abre quinta às 18:00",
    looks: [["sex 00h01", "2026-12-18T03:01:00Z", false], ["sex 01h59", "2026-12-18T04:59:00Z", false]] },
  { label: "quinta 18h–02h, sem exceção", week: THURSDAY_ONLY, kind: null, savedAt: "2026-12-17T13:00:00Z", looks: [["sex 00h01", "2026-12-18T03:01:00Z", true], ["sex 02h00", "2026-12-18T05:00:00Z", false]] }
];

(async () => {
  const browser = await launchOffline(chromium);
  const works = new Map();
  for (const testCase of CASES) {
    if (!works.has(testCase.week)) { works.set(testCase.week, makeWork(testCase.week)); }
    const work = works.get(testCase.week);
    for (const tz of ["America/Sao_Paulo", "UTC"]) {
      const name = testCase.label + " / " + (tz === "UTC" ? "UTC" : "São Paulo");
      const ctx = await browser.newContext({ ...devices["iPhone 13"], locale: "pt-BR", timezoneId: tz });
      await ctx.route(/^https?:/, (route) => route.abort());
      const page = await ctx.newPage(); const errors = []; page.on("pageerror", (error) => errors.push(error.message));
      await page.clock.install({ time: at(testCase.savedAt) });
      if (testCase.kind) { await saveMark(page, work, testCase.kind, testCase.hours); } else { await page.goto("file://" + path.join(work, "index.html")); }
      for (const [lookLabel, instant, accepts] of testCase.looks) {
        await page.clock.setFixedTime(at(instant));
        const open = await measure(page);
        await page.reload(); await page.waitForSelector("#screen-root");
        const reloaded = await measure(page);
        for (const [phase, got] of [["com a página aberta", open], ["depois de recarregar", reloaded]]) {
          check(name + " · " + lookLabel + " " + phase + ": revisão " + (accepts ? "liberada" : "bloqueada"), got.reviewAllowed === accepts, JSON.stringify(got));
          check(name + " · " + lookLabel + " " + phase + ": botão " + (accepts ? "liberado" : "bloqueado"), !/bloqueado/.test(got.button) === accepts, got.button);
          if (testCase.nextOpening && !accepts) { check(name + " · " + lookLabel + " " + phase + ": aviso '" + testCase.nextOpening + "'", got.nextOpening === testCase.nextOpening && got.notice.includes(testCase.nextOpening), JSON.stringify([got.nextOpening, got.notice])); }
        }
        check(name + " · " + lookLabel + ": fachada e chip iguais antes e depois de recarregar", open.facade === reloaded.facade && open.chip === reloaded.chip, JSON.stringify([open.facade, open.chip, reloaded.facade, reloaded.chip]));
      }
      check(name + " · nenhum erro de página", errors.length === 0, errors.join("; "));
      await ctx.close();
    }
  }
  await browser.close();
  works.forEach((work) => fs.rmSync(work, { recursive: true, force: true }));
  console.log(failures.length ? "\n" + failures.length + " falha(s)" : "\nTudo certo");
  process.exit(failures.length ? 1 : 0);
})();
