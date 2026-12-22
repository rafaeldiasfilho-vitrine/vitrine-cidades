"use strict";
/* Bug 22/12 (revisão do Dot): às 12h13 de Ibirá a "Marmita do dia, retirar até 11h30" ainda entrava na sacola pela
   ficha. Datas fixas: quarta-feira, 02/12/2026. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { cityDate } = require("./city_time_helper.js");
const { checkProductOrderWindow } = require("../src/product_order_window_logic.js");
const { checkCartItemsAvailable } = require("../src/checkout_form_logic.js");
const { DEMO_FOOD_BUSINESSES } = require("../data/demo_food_businesses_data.js");

const MARMITA = { productSlug: "marmita-do-dia", productName: "Marmita do dia", orderUntil: "11:30", priceCents: 1800 };

test("before, at and after the limit, on the city clock", () => {
  assert.deepEqual(checkProductOrderWindow(MARMITA, cityDate(2026, 11, 2, 11, 29)), { code: "SUCCESS_BEFORE_LIMIT", untilLabel: "11h30" }); // quarta
  assert.equal(checkProductOrderWindow(MARMITA, cityDate(2026, 11, 2, 11, 30)).code, "ERROR_PAST_LIMIT"); // quarta, no limite
  const after = checkProductOrderWindow(MARMITA, cityDate(2026, 11, 2, 12, 13)); // quarta
  assert.equal(after.code, "ERROR_PAST_LIMIT");
  assert.match(after.reason, /Marmita do dia só é pedido até 11h30\. Encerrado por hoje; volta amanhã\./);
});

test("the answer is the same whatever the device time zone (the helper builds UTC instants)", () => {
  // 14h29 UTC = 11h29 em Ibirá; 15h13 UTC = 12h13 em Ibirá; quarta-feira 02/12/2026
  assert.equal(checkProductOrderWindow(MARMITA, new Date(Date.UTC(2026, 11, 2, 14, 29))).code, "SUCCESS_BEFORE_LIMIT");
  assert.equal(checkProductOrderWindow(MARMITA, new Date(Date.UTC(2026, 11, 2, 15, 13))).code, "ERROR_PAST_LIMIT");
});

test("products without a limit, bad limits and bad dates", () => {
  assert.equal(checkProductOrderWindow({ productSlug: "x" }, cityDate(2026, 11, 2, 23, 0)).code, "SUCCESS_NO_LIMIT"); // quarta
  assert.equal(checkProductOrderWindow({ orderUntil: "25:00" }, cityDate(2026, 11, 2, 9, 0)).code, "ERROR_INVALID_INPUT"); // quarta
  assert.equal(checkProductOrderWindow(MARMITA, new Date("x")).code, "ERROR_INVALID_INPUT");
});

test("the checkout holds the store's order when a bag item passed its limit", () => {
  const business = { businessSlug: "cida", menuSections: [{ products: [MARMITA] }] };
  const items = [{ businessSlug: "cida", productSlug: "marmita-do-dia", productName: "Marmita do dia" }];
  const findProduct = (shop, slug) => shop.menuSections[0].products.find((product) => product.productSlug === slug) || null;
  assert.equal(checkCartItemsAvailable(business, items, findProduct, cityDate(2026, 11, 2, 11, 0)).code, "SUCCESS_ITEMS_AVAILABLE"); // quarta
  const late = checkCartItemsAvailable(business, items, findProduct, cityDate(2026, 11, 2, 12, 13)); // quarta
  assert.equal(late.code, "ERROR_PRODUCT_PAST_LIMIT");
  assert.match(late.reason, /até 11h30.*Retire o item para continuar\./);
  assert.equal(checkCartItemsAvailable(business, items, findProduct).code, "SUCCESS_ITEMS_AVAILABLE", "no date: only sold-out is checked, as before");
});

test("sample data: every 'retirar até' in a description carries the matching orderUntil", () => {
  for (const business of DEMO_FOOD_BUSINESSES) {
    for (const product of business.menuSections.flatMap((section) => section.products)) {
      const said = /retirar até (\d{1,2})h(\d{2})?/i.exec(product.productDescription || "");
      if (!said) { continue; }
      assert.equal(product.orderUntil, said[1].padStart(2, "0") + ":" + (said[2] || "00"), product.productSlug);
    }
  }
});

test("wiring: menu, product sheet, shared link, bag, checkout and reorder all ask the same rule", () => {
  const fs = require("node:fs");
  const read = (file) => fs.readFileSync(require("node:path").join(__dirname, "..", file), "utf8");
  assert.match(read("src/cart_state.js"), /checkProductOrderWindow\(product, new Date\(\)\)[\s\S]*ERROR_PRODUCT_PAST_LIMIT/);
  const page = read("src/screen_business_page.js");
  assert.match(page, /encerrado hoje, era até/);
  assert.match(page, /pedidos até ' \+\s*checkProductOrderWindow\(menuProduct, new Date\(\)\)\.untilLabel \+ "; não dá para encomendar para outro dia/);
  assert.match(page, /sharedWindow\.code === "ERROR_PAST_LIMIT"/);
  assert.match(page, /showToastMessage\(addResult\.reason \|\|/);
  assert.match(read("src/screen_cart_checkout.js"), /ERROR_PRODUCT_\(SOLD_OUT\|PAST_LIMIT\)/);
  assert.match(read("src/screen_order_track.js"), /if \(addResult\.code !== "SUCCESS_ITEM_ADDED"\) \{ reorderPlan\.skippedNames\.push/);
  const index = read("index.html");
  assert.ok(index.indexOf("src/city_clock_logic.js") < index.indexOf("src/product_order_window_logic.js"));
  assert.ok(index.indexOf("src/product_order_window_logic.js") < index.indexOf("src/checkout_form_logic.js"));
});
