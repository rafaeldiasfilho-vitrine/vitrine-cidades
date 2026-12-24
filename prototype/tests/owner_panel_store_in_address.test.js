"use strict";
/* Regression (22/12 round, issue #2): reloading #/painel went back to the first store because the chosen store lived
   only in memory. Now #/painel/<slug> and #/aparencia/<slug> carry it, like #/dono/<slug> already did. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const { parseRouteFromHash } = require("../src/route_parsing_logic.js");

test("the route parser keeps the store slug for painel and aparencia", () => {
  assert.equal(parseRouteFromHash("#/painel/sushi-hana-demo").routeParam, "sushi-hana-demo");
  assert.equal(parseRouteFromHash("#/aparencia/sushi-hana-demo").routeParam, "sushi-hana-demo");
});

test("the router passes the slug, the screens use it and the selector writes it to the address", () => {
  const router = read("src/app_router.js");
  assert.match(router, /renderMerchantPanelScreen\(screenRootElement, routeParam\)/);
  assert.match(router, /renderStoreLookScreen\(screenRootElement, routeParam\)/);
  ["src/screen_merchant_panel.js", "src/screen_store_look.js"].forEach((file) => {
    const source = read(file);
    assert.match(source, /routeBusinessSlug/);
    assert.match(source, /history\.replaceState\(null, "", "#\/(painel|aparencia)\/" \+ encodeURIComponent/);
  });
  const tabs = read("src/screen_owner_dashboard.js");
  assert.match(tabs, /"#\/painel" \+ slugPath/);
  assert.match(tabs, /"#\/aparencia" \+ slugPath/);
});
