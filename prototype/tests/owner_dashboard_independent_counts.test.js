"use strict";
/* vitrine-handoff #2 (8095595215): o painel não sabe qual abertura virou pedido. Aberturas e pedidos entregues
   são contagens independentes: nada de teto de um sobre o outro, nem percentual que ligue os dois. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const context = vm.createContext({ console, isMerchantFeatureEnabled: () => false, resolveMerchantPlan: () => "pro" });
for (const file of ["merchant_dashboard_logic.js", "screen_owner_dashboard.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "src", file), "utf8"), context, { filename: file });
}
context.escapeHtmlText = (text) => String(text);
context.formatPriceCentsAsBRL = (cents) => "R$ " + (cents / 100).toFixed(2);

const CAUSAL = /seguiram|viraram|de quem visitou|pedem|ninguém pediu/i;
const plain = (value) => JSON.parse(JSON.stringify(value));
const counts = (summary) => plain(context.buildVisitFunnel(summary)).map((step) => [step.stepLabel, step.stepCount]);

function day(daysAgo, openings, units) {
  const startMs = new Date(2026, 11, 27 - daysAgo).getTime();
  const orders = units ? [{ placedAtMs: startMs + 3600000, totalCents: units * 100, items: [{ productSlug: "x", productName: "X", quantity: units, unitPriceCents: 100 }] }] : [];
  return { dateKey: "d" + daysAgo, dayStartMs: startMs, weekdayIndex: new Date(startMs).getDay(), orders, productClicks: { x: openings }, productViewers: openings, storeVisits: openings };
}
const historyOf = (...days) => ({ days, productCatalog: { x: { productName: "Coxinha", productEmoji: "" } } });
const rankingHtml = (history) => context.buildProductRankingHtml(history, { canSeeReports: true, canSeeTrends: true });
function funnelHtml(summary) {
  const original = context.summarizeHistoryPeriod;
  context.summarizeHistoryPeriod = () => summary;
  try { return context.buildVisitFunnelHtml(historyOf()); } finally { context.summarizeHistoryPeriod = original; }
}

test("bug dashboard cut delivered orders down to the viewers (100/8/12 showed 8)", () => {
  const summary = { storeVisits: 100, productViewers: 8, productClicks: 8, orderCount: 12 };
  assert.deepEqual(counts(summary), [["Visitas estimadas", 100], ["Aberturas de produtos", 8], ["Pedidos entregues", 12]]);
  const html = funnelHtml(summary);
  assert.match(html, /Pedidos entregues<\/span><strong>12</);
  assert.doesNotMatch(html, CAUSAL);
  assert.doesNotMatch(html, /\d\s*%/);
});

test("bug dashboard claimed 160% followed when orders outnumbered openings (5/8/12)", () => {
  const summary = { storeVisits: 5, productViewers: 8, productClicks: 8, orderCount: 12 };
  assert.deepEqual(counts(summary).map((row) => row[1]), [5, 8, 12]);
  assert.doesNotMatch(funnelHtml(summary), /160|\d\s*%/);
});

test("bug dashboard tied a previous order to one opening as 100% converted", () => {
  const history = historyOf(day(2, 0, 5), day(1, 1, 0), day(0, 0, 0));
  const html = rankingHtml(history);
  assert.match(html, /1 cliques?</);
  assert.match(html, /5 unidades entregues/);
  assert.doesNotMatch(html, CAUSAL);
  assert.doesNotMatch(html, /\d\s*% das/);
  assert.equal("conversionPercent" in context.rankProductsForPeriod(history, 7, 1)[0], false);
});

test("independent counts hold for repeated openings, yesterday against today, and empty periods", () => {
  const repeated = historyOf(day(1, 30, 0), day(0, 0, 0));
  assert.deepEqual(counts(context.summarizeHistoryPeriod(repeated, 7, 1)).map((row) => row[1]), [30, 30, 0]);
  const todayOnly = historyOf(day(1, 0, 2), day(0, 9, 0));
  assert.deepEqual(counts(context.summarizeHistoryPeriod(todayOnly, 7, 1)).map((row) => row[1]), [0, 0, 1]);
  assert.deepEqual(counts({ storeVisits: 0, productClicks: 0, productViewers: 0, orderCount: 0 }).map((row) => row[1]), [0, 0, 0]);
  assert.doesNotMatch(funnelHtml({ storeVisits: 0, productClicks: 0, productViewers: 0, orderCount: 0 }), /NaN|Infinity/);
});

test("bug dashboard product tip asserted that only N% of openings ordered", () => {
  const history = { days: [Object.assign(day(1, 0, 0), {
    productClicks: { x: 40, y: 40 },
    orders: [{ placedAtMs: 0, totalCents: 3000, items: [{ productSlug: "y", productName: "Y", quantity: 30, unitPriceCents: 100 }] }]
  })], productCatalog: { x: { productName: "Coxinha", productEmoji: "" }, y: { productName: "Pastel", productEmoji: "" } } };
  const tip = plain(context.buildOwnerTips(history, 7, 0)).find((entry) => entry.tipKind === "product");
  assert.match(tip.tipText, /Coxinha.*40 cliques.*0 unidades em pedidos entregues/);
  assert.doesNotMatch(tip.tipText, CAUSAL);
  assert.doesNotMatch(tip.tipText, /%/);
});

test("bug dashboard only said the numbers were invented in the footer", () => {
  assert.match(funnelHtml({ storeVisits: 1, productClicks: 1, productViewers: 1, orderCount: 1 }), /Demonstração: números inventados/);
  assert.match(fs.readFileSync(path.join(__dirname, "..", "src", "screen_owner_dashboard.js"), "utf8"), /id="owner-week-chart-title">[^\n]*buildDemoNoteHtml\(\)/);
  assert.match(fs.readFileSync(path.join(__dirname, "..", "src", "screen_owner_dashboard.js"), "utf8"), /id="owner-chart-title">[\s\S]{0,200}buildDemoNoteHtml\(\)[\s\S]{0,80}id="owner-sales-chart"/);
});

test("bug dashboard presented product clicks as real visits to the store", () => {
  assert.match(funnelHtml({ storeVisits: 2, productClicks: 2, productViewers: 2, orderCount: 0 }), /Visitas estimadas contam cliques em produtos, não visitas reais/);
  const definitions = plain(context.listOwnerMetricDefinitions({ canSeeTrends: true, canSeeReports: true, historyChart: "" }));
  const visits = definitions.find((metric) => metric.metricKey === "visits");
  assert.equal(visits.metricName, "Visitas estimadas");
  assert.match(visits.limitation, /cliques em produtos, não visitas reais/);
  assert.doesNotMatch(JSON.stringify(definitions), /alguém abriu a página|A página da loja é aberta|Loja aberta/);
  assert.match(fs.readFileSync(path.join(__dirname, "..", "src", "screen_owner_dashboard.js"), "utf8"), /label: "Visitas estimadas"/);
});

test("bug dashboard annual chart had no demo notice next to it", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "screen_owner_dashboard.js"), "utf8");
  assert.match(source, /id="owner-months-title">Últimos 12 meses<\/h2>' \+ buildDemoNoteHtml\(\)/);
});
