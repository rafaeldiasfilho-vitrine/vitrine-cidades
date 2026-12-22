"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { pickHomeHighlights, listDailyOffers } = require("../src/home_context_logic.js");
const { cityDate } = require("./city_time_helper.js"); /* Ibirá time, whatever the machine's time zone */

const EVERY_DAY = (turns) => ({ sun: turns, mon: turns, tue: turns, wed: turns, thu: turns, fri: turns, sat: turns });

function buildFoodShop(slug, categorySlug, weeklyHours, offer, products) {
  return {
    businessSlug: slug, businessName: "Loja " + slug, categorySlug: categorySlug, weeklyHours: weeklyHours,
    dailyOffer: offer,
    menuSections: [{ sectionName: "Tudo", products: products || [
      { productSlug: "prato", productName: "Prato feito", priceCents: 1800 },
      { productSlug: "esgotado", productName: "Suco", priceCents: 900, soldOut: true }
    ] }]
  };
}

const LUNCH_SHOP = buildFoodShop("caseira", "comida-caseira", EVERY_DAY([["11:00", "15:00"]]), { productSlug: "prato", fromCents: 2200, toCents: 1800 });
const NIGHT_SHOP = buildFoodShop("trevo", "lanchonetes", EVERY_DAY([["18:00", "23:30"]]), { productSlug: "prato", fromCents: 2200, toCents: 1800 });
const NIGHT_SUSHI = buildFoodShop("hana", "japonesa", EVERY_DAY([["18:00", "23:30"]]), { productSlug: "prato", fromCents: 7900, toCents: 6900 });
const PHARMACY = { businessSlug: "farma", businessName: "Farmácia Central", categorySlug: "farmacias", phoneLine: "(17) 3500-0001 (fictício)",
  weeklyHours: EVERY_DAY([["08:00", "22:00"]]), pharmacyProducts: [], dailyOffer: { productSlug: "x", fromCents: 100, toCents: 50 } };
const ROSTER = { sourceLabel: "Teste", responsibleName: "Teste", updatedAtIso: "2026-11-30", isConfirmed: true,
  entries: [{ pharmacySlug: "farma", startDate: "2026-11-30", endDate: "2026-12-06" }] };
const EMPTY_CART = { items: [] };

const kindsOf = (result) => result.highlights.map((h) => h.kind);
const sentenceOf = (highlight) => highlight.sentenceParts.map((p) => p.text).join("");

test("lunch time shows the open food shop offer with the time in the reason", () => {
  // 2026-12-02 is a Wednesday, 11:52
  const result = pickHomeHighlights([LUNCH_SHOP, NIGHT_SHOP, PHARMACY], ROSTER, EMPTY_CART, cityDate(2026, 11, 2, 11, 52));
  assert.equal(result.code, "SUCCESS_HIGHLIGHTS_PICKED");
  assert.deepEqual(kindsOf(result), ["meal", "duty"]);
  const meal = result.highlights[0];
  assert.equal(meal.reasonText, "11:52 · quase hora do almoço");
  assert.equal(meal.businessSlug, "caseira");
  assert.equal(meal.actionLabel, "Pedir agora");
  assert.equal(meal.actionRoute, "#/loja/caseira/prato");
  assert.equal(meal.tagText, "R$ 18");
  assert.ok(meal.sentenceParts.some((p) => p.isHighlighted && p.text === "Prato feito"));
});

test("dinner time picks a shop open at night", () => {
  // 2026-12-02 is a Wednesday, 19:30
  const result = pickHomeHighlights([LUNCH_SHOP, NIGHT_SHOP, PHARMACY], ROSTER, EMPTY_CART, cityDate(2026, 11, 2, 19, 30));
  assert.deepEqual(kindsOf(result), ["meal", "duty"]);
  assert.equal(result.highlights[0].reasonText, "19:30 · hora do jantar");
  assert.equal(result.highlights[0].businessSlug, "trevo");
});

test("friday night adds a japonesa or lanchonetes offer from a different shop", () => {
  // 2026-12-04 is a Friday, 20:10
  const result = pickHomeHighlights([NIGHT_SHOP, NIGHT_SUSHI, PHARMACY], ROSTER, EMPTY_CART, cityDate(2026, 11, 4, 20, 10));
  assert.deepEqual(kindsOf(result), ["meal", "weekend", "duty"]);
  assert.equal(result.highlights[1].reasonText, "20:10 · sexta à noite");
  assert.equal(result.highlights[1].actionLabel, "Ver oferta");
  assert.notEqual(result.highlights[1].businessSlug, result.highlights[0].businessSlug);
});

test("saturday night counts too, but not a weekday night", () => {
  // 2026-12-05 is a Saturday, 18:05; 2026-12-02 is a Wednesday
  const saturday = pickHomeHighlights([NIGHT_SHOP, NIGHT_SUSHI, PHARMACY], ROSTER, EMPTY_CART, cityDate(2026, 11, 5, 18, 5));
  assert.equal(saturday.highlights[1].reasonText, "18:05 · sábado à noite");
  const wednesday = pickHomeHighlights([NIGHT_SHOP, NIGHT_SUSHI, PHARMACY], ROSTER, EMPTY_CART, cityDate(2026, 11, 2, 20, 10));
  assert.ok(!kindsOf(wednesday).includes("weekend"));
});

test("a closed shop never gets an offer highlight", () => {
  // 2026-12-02 is a Wednesday, 12:30: the night shop is closed
  const result = pickHomeHighlights([NIGHT_SHOP, PHARMACY], ROSTER, EMPTY_CART, cityDate(2026, 11, 2, 12, 30));
  assert.deepEqual(kindsOf(result), ["duty"]);
});

test("a bag waiting on a closed shop says when it opens", () => {
  // 2026-12-02 is a Wednesday, 12:30
  const cart = { items: [{ businessSlug: "trevo", productSlug: "prato", quantity: 1 }] };
  const result = pickHomeHighlights([NIGHT_SHOP, PHARMACY], ROSTER, cart, cityDate(2026, 11, 2, 12, 30));
  assert.deepEqual(kindsOf(result), ["bag", "duty"]);
  assert.equal(sentenceOf(result.highlights[0]), "Sua sacola espera a Loja trevo abrir às 18:00");
  assert.equal(result.highlights[0].actionRoute, "#/carrinho");
});

test("a sold-out or missing offer product is skipped", () => {
  // 2026-12-02 is a Wednesday, 12:00
  const soldOut = buildFoodShop("a", "comida-caseira", EVERY_DAY([["11:00", "15:00"]]), { productSlug: "esgotado", fromCents: 1000, toCents: 900 });
  const missing = buildFoodShop("b", "comida-caseira", EVERY_DAY([["11:00", "15:00"]]), { productSlug: "nao-existe", fromCents: 1000, toCents: 900 });
  const date = cityDate(2026, 11, 2, 12, 0);
  assert.deepEqual(listDailyOffers([soldOut, missing], date).offers, []);
  assert.deepEqual(kindsOf(pickHomeHighlights([soldOut, missing, PHARMACY], ROSTER, EMPTY_CART, date)), ["duty"]);
});

test("a pharmacy never gets a promotion, only the duty highlight with a call", () => {
  // 2026-12-02 is a Wednesday, 12:00
  const date = cityDate(2026, 11, 2, 12, 0);
  assert.deepEqual(listDailyOffers([PHARMACY], date).offers, []);
  const result = pickHomeHighlights([PHARMACY], ROSTER, EMPTY_CART, date);
  assert.deepEqual(kindsOf(result), ["duty"]);
  assert.equal(result.highlights[0].actionLabel, "Ligar");
  assert.equal(result.highlights[0].isDemoCall, true);
  assert.equal(result.highlights[0].businessSlug, "farma");
});

test("empty list or bad input returns no highlights and no offers", () => {
  // 2026-12-02 is a Wednesday, 12:00
  const date = cityDate(2026, 11, 2, 12, 0);
  assert.deepEqual(pickHomeHighlights([], ROSTER, EMPTY_CART, date), { code: "SUCCESS_HIGHLIGHTS_PICKED", highlights: [] });
  assert.equal(pickHomeHighlights(null, ROSTER, EMPTY_CART, date).code, "ERROR_INVALID_INPUT");
  assert.equal(listDailyOffers([], new Date("bad")).code, "ERROR_INVALID_INPUT");
});

test("never more than 4 highlights, duty kept last", () => {
  // 2026-12-04 is a Friday, 20:10
  const cart = { items: [{ businessSlug: "caseira", productSlug: "prato", quantity: 1 }] };
  const result = pickHomeHighlights([LUNCH_SHOP, NIGHT_SHOP, NIGHT_SUSHI, PHARMACY], ROSTER, cart, cityDate(2026, 11, 4, 20, 10));
  assert.ok(result.highlights.length <= 4);
  assert.equal(result.highlights[result.highlights.length - 1].kind, "duty");
});

test("daily offers list open shops with old and new price", () => {
  // 2026-12-02 is a Wednesday, 20:00
  const result = listDailyOffers([LUNCH_SHOP, NIGHT_SHOP, NIGHT_SUSHI], cityDate(2026, 11, 2, 20, 0));
  assert.equal(result.code, "SUCCESS_OFFERS_LISTED");
  assert.deepEqual(result.offers.map((o) => o.businessSlug), ["trevo", "hana"]);
  assert.equal(result.offers[0].productName, "Prato feito");
  assert.equal(result.offers[0].fromCents, 2200);
  assert.equal(result.offers[0].toCents, 1800);
});

test("the sample data has daily offers that point to real products", () => {
  const { DEMO_FOOD_BUSINESSES } = require("../data/demo_food_businesses_data.js");
  // 2026-12-02 is a Wednesday, 20:00 (the smoke flow clock)
  const offers = listDailyOffers(DEMO_FOOD_BUSINESSES, cityDate(2026, 11, 2, 20, 0)).offers;
  assert.ok(offers.length >= 2);
});

test("store initials and pastel colour keep #1A1A1A readable (AA) for every sample shop", () => {
  const { buildHomeStoreInitials, pickHomeStorePastel } = require("../src/home_context_logic.js");
  assert.equal(buildHomeStoreInitials("Lanchonete do Trevo"), "LT");
  assert.equal(buildHomeStoreInitials("Sushi Hana"), "SH");
  assert.equal(buildHomeStoreInitials("Bia"), "B");
  assert.equal(buildHomeStoreInitials(""), "?");
  const luminance = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const all = [].concat(require("../data/demo_food_businesses_data.js").DEMO_FOOD_BUSINESSES, require("../data/demo_pharmacy_data.js").DEMO_PHARMACIES,
    require("../data/demo_service_businesses_data.js").DEMO_SERVICE_BUSINESSES, require("../data/demo_retail_businesses_data.js").DEMO_RETAIL_BUSINESSES,
    [{ businessSlug: "dark", coverGradient: ["#18692F", "#0C2E1C"] }, {}]);
  for (const business of all) {
    const pastel = pickHomeStorePastel(business);
    assert.match(pastel, /^#[0-9A-F]{6}$/i);
    assert.ok((luminance(pastel) + 0.05) / (luminance("#1A1A1A") + 0.05) >= 4.5, business.businessSlug + " " + pastel);
  }
});

test("bug 22/12 (revisão do Dot): oferta do dia nunca aponta para produto com prazo de retirada, como a marmita 'retirar até 11h30'", () => {
  const { DEMO_FOOD_BUSINESSES } = require("../data/demo_food_businesses_data.js");
  for (const business of DEMO_FOOD_BUSINESSES.filter((shop) => shop.dailyOffer)) {
    const product = business.menuSections.flatMap((section) => section.products).find((item) => item.productSlug === business.dailyOffer.productSlug);
    assert.ok(product, business.businessSlug + ": oferta aponta para produto que existe");
    assert.doesNotMatch(String(product.productDescription || ""), /retirar até|até \d{1,2}h/i, business.businessSlug + ": " + product.productSlug);
  }
});
