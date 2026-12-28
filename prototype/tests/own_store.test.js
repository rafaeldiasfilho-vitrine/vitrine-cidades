"use strict";
/* Editor da loja própria: cardápio e dados e horário (mapa de telas, pacote 2, 14/12). */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const O = require("../src/own_store_logic.js");
const M = require("../src/own_store_menu_logic.js");

const APPROVED = { signupId: "signup-1", statusKey: "approved", businessSlug: "pastelaria-da-ana", businessName: "Pastelaria da Ana", categorySlug: "lanchonetes",
  addressLine: "Rua das Flores, 120, Centro", whatsappNumber: "5517991234567", openDays: ["mon", "tue", "wed"], opensAt: "08:00", closesAt: "18:00", deliveryAvailable: false, pickupAvailable: true };
function newStore() { return O.createOwnStoreFromSignup(APPROVED).store; }
function product(name, price, section) { return { productName: name, priceText: price, sectionName: section || "" }; }

test("the store is created only from an approved signup of a food category, with the signup's days and hours", () => {
  const created = O.createOwnStoreFromSignup(APPROVED);
  assert.equal(created.code, "SUCCESS_OWN_STORE_CREATED");
  assert.deepEqual(created.store.weeklyHours.mon, [["08:00", "18:00"]]);
  assert.deepEqual(created.store.weeklyHours.sun, []);
  assert.equal(O.createOwnStoreFromSignup(Object.assign({}, APPROVED, { statusKey: "pending" })).code, "ERROR_SIGNUP_NOT_APPROVED");
  assert.equal(O.createOwnStoreFromSignup(Object.assign({}, APPROVED, { categorySlug: "beleza" })).code, "ERROR_EDITOR_NOT_AVAILABLE_FOR_CATEGORY");
  assert.equal(O.createOwnStoreFromSignup(null).code, "ERROR_SIGNUP_NOT_APPROVED");
});

test("adding a product checks name, price and group, and puts it in the default group when none is given", () => {
  assert.equal(M.addOwnProduct(newStore(), product("A", "8,00")).code, "ERROR_PRODUCT_NAME_MISSING");
  assert.equal(M.addOwnProduct(newStore(), product("Pastel", "")).code, "ERROR_PRODUCT_PRICE_INVALID");
  assert.equal(M.addOwnProduct(newStore(), product("Pastel", "0")).code, "ERROR_PRODUCT_PRICE_INVALID");
  assert.equal(M.addOwnProduct(newStore(), product("Pastel", "abc")).code, "ERROR_PRODUCT_PRICE_INVALID");
  assert.equal(M.addOwnProduct(newStore(), product("Pastel", "8,00", "x")).code, "ERROR_PRODUCT_SECTION_INVALID");
  const added = M.addOwnProduct(newStore(), product("Pastel de carne", "8,00"));
  assert.equal(added.code, "SUCCESS_PRODUCT_ADDED");
  assert.equal(added.store.sections[0].sectionName, "Cardápio");
  assert.equal(added.store.sections[0].products[0].priceCents, 800);
  assert.equal(added.productSlug, "pastel-de-carne");
});

test("the same name is refused inside a group but allowed in another, and slugs never collide", () => {
  let store = M.addOwnProduct(newStore(), product("Pastel", "8,00", "Salgados")).store;
  assert.equal(M.addOwnProduct(store, product("PASTEL", "9,00", "Salgados")).code, "ERROR_PRODUCT_DUPLICATE");
  const other = M.addOwnProduct(store, product("Pastel", "5,00", "Mini"));
  assert.equal(other.code, "SUCCESS_PRODUCT_ADDED");
  assert.equal(other.productSlug, "pastel-2");
});

test("the free plan stops at 30 products", () => {
  let store = newStore();
  for (let index = 0; index < M.OWN_STORE_PRODUCT_LIMIT; index += 1) { store = M.addOwnProduct(store, product("Produto " + index, "5,00")).store; }
  assert.equal(M.addOwnProduct(store, product("Mais um", "5,00")).code, "ERROR_PRODUCT_LIMIT_REACHED");
});

test("editing changes the price and can move the product to another group; an emptied group disappears", () => {
  let store = M.addOwnProduct(newStore(), product("Caldo", "6,00", "Salgados")).store;
  const edited = M.updateOwnProduct(store, "caldo", { productName: "Caldo de cana", priceText: "7,50", sectionName: "Bebidas" });
  assert.equal(edited.code, "SUCCESS_PRODUCT_UPDATED");
  assert.deepEqual(edited.store.sections.map((section) => section.sectionName), ["Bebidas"]);
  assert.equal(edited.store.sections[0].products[0].priceCents, 750);
  assert.equal(M.updateOwnProduct(store, "nao-existe", product("X1", "1,00")).code, "ERROR_PRODUCT_NOT_FOUND");
});

test("sold out and hidden are separate: hidden leaves the client's menu, sold out stays marked", () => {
  let store = M.addOwnProduct(newStore(), product("Pastel", "8,00")).store;
  store = M.addOwnProduct(store, product("Caldo", "6,00")).store;
  store = M.setOwnProductFlag(store, "pastel", "hidden", true).store;
  store = M.setOwnProductFlag(store, "caldo", "soldOut", true).store;
  const business = O.buildBusinessFromOwnStore(store);
  assert.deepEqual(business.menuSections[0].products.map((item) => [item.productSlug, item.soldOut]), [["caldo", true]]);
  assert.equal(M.setOwnProductFlag(store, "caldo", "price", true).code, "ERROR_PRODUCT_NOT_FOUND");
});

test("removing and reordering work inside the group and stop at the edges", () => {
  let store = newStore();
  ["Um", "Dois", "Tres"].forEach((name) => { store = M.addOwnProduct(store, product(name, "1,00", "Grupo")).store; });
  const names = (current) => current.sections[0].products.map((item) => item.productName);
  assert.deepEqual(names(M.moveOwnProduct(store, "tres", -1).store), ["Um", "Tres", "Dois"]);
  assert.equal(M.moveOwnProduct(store, "um", -1).code, "SUCCESS_PRODUCT_AT_EDGE");
  assert.equal(M.moveOwnProduct(store, "tres", 1).code, "SUCCESS_PRODUCT_AT_EDGE");
  assert.deepEqual(names(M.removeOwnProduct(store, "dois").store), ["Um", "Tres"]);
  assert.deepEqual(M.removeOwnProduct(M.removeOwnProduct(M.removeOwnProduct(store, "um").store, "dois").store, "tres").store.sections, []);
});

const DAYS = () => { const days = {}; O.OWN_STORE_DAY_KEYS.forEach((key) => { days[key] = { isOpen: key !== "sun", opensAt: "09:00", closesAt: "19:00" }; }); return days; };
const DETAILS = () => ({ addressLine: "Rua Nova, 50", whatsappText: "(17) 98888-7777", days: DAYS(), deliveryAvailable: true, pickupAvailable: true, deliveryFeeText: "5,00",
  avgPrepMinutes: "25", paymentMethods: ["Pix", "Dinheiro"], shortDescription: "Pastel na hora" });

test("details: a complete form saves hours per day, fee in cents and a normalized WhatsApp", () => {
  const saved = O.updateOwnStoreDetails(newStore(), DETAILS());
  assert.equal(saved.code, "SUCCESS_DETAILS_SAVED");
  assert.deepEqual(saved.store.weeklyHours.sat, [["09:00", "19:00"]]);
  assert.deepEqual(saved.store.weeklyHours.sun, []);
  assert.equal(saved.store.deliveryFeeCents, 500);
  assert.equal(saved.store.whatsappNumber, "5517988887777");
  assert.equal(O.updateOwnStoreDetails(newStore(), Object.assign(DETAILS(), { deliveryFeeText: "" })).store.deliveryFeeCents, null);
});

test("details: each wrong field has its own code", () => {
  const cases = [[{ addressLine: "Rua" }, "ERROR_DETAILS_ADDRESS_MISSING"], [{ whatsappText: "1" }, "ERROR_DETAILS_WHATSAPP_INVALID"],
    [{ deliveryAvailable: false, pickupAvailable: false }, "ERROR_DETAILS_NO_HANDOFF"], [{ deliveryFeeText: "cinco" }, "ERROR_DETAILS_FEE_INVALID"],
    [{ avgPrepMinutes: "2" }, "ERROR_DETAILS_PREP_INVALID"], [{ avgPrepMinutes: "abc" }, "ERROR_DETAILS_PREP_INVALID"], [{ paymentMethods: [] }, "ERROR_DETAILS_NO_PAYMENT"], [{ paymentMethods: ["Fiado"] }, "ERROR_DETAILS_NO_PAYMENT"]];
  cases.forEach(([change, code]) => assert.equal(O.updateOwnStoreDetails(newStore(), Object.assign(DETAILS(), change)).code, code, code));
  const badHours = DETAILS(); badHours.days.tue.closesAt = "09:00";
  const badResult = O.updateOwnStoreDetails(newStore(), badHours);
  assert.equal(badResult.code, "ERROR_DETAILS_HOURS_INVALID");
  assert.equal(badResult.dayKey, "tue");
  const closedAll = DETAILS(); O.OWN_STORE_DAY_KEYS.forEach((key) => { closedAll.days[key].isOpen = false; });
  assert.equal(O.updateOwnStoreDetails(newStore(), closedAll).code, "ERROR_DETAILS_NO_OPEN_DAY");
});

test("the store is in the vitrine only when approved, owned by this signup and with a visible product", () => {
  const empty = newStore();
  assert.equal(O.isOwnStorePublished(empty, APPROVED), false);
  const withProduct = M.addOwnProduct(empty, product("Pastel", "8,00")).store;
  assert.equal(O.isOwnStorePublished(withProduct, APPROVED), true);
  assert.equal(O.isOwnStorePublished(withProduct, Object.assign({}, APPROVED, { statusKey: "pending" })), false);
  assert.equal(O.isOwnStorePublished(withProduct, Object.assign({}, APPROVED, { signupId: "other" })), false);
  assert.equal(O.isOwnStorePublished(M.setOwnProductFlag(withProduct, "pastel", "hidden", true).store, APPROVED), false);
  assert.equal(O.isOwnStorePublished(null, APPROVED), false);
});

test("the business built for the vitrine has the shape the shop page needs and never carries a real-WhatsApp authorization", () => {
  const store = M.addOwnProduct(newStore(), product("Pastel", "8,00")).store;
  const business = O.buildBusinessFromOwnStore(store);
  ["businessSlug", "businessName", "categorySlug", "coverEmoji", "coverGradient", "weeklyHours", "menuSections", "paymentMethods", "avgPrepMinutes"].forEach((key) => assert.ok(business[key] !== undefined, key));
  assert.equal(business.verificationStatus, "claimed");
  assert.equal(business.realWhatsappAuthorized, undefined);
  assert.equal(business.menuSections[0].products[0].priceCents, 800);
});

test("the editor is wired: route, scripts, vitrine list, search, first steps and patrol scenarios", () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  assert.match(read("src/app_router.js"), /routeName === "editar-loja"[^\n]*renderOwnStoreEditorScreen/);
  assert.match(read("src/app_router.js"), /listPublishedOwnBusinesses\(\)\)/);
  assert.match(read("src/screen_category_and_search.js"), /listPublishedOwnBusinesses/);
  const index = read("index.html");
  ["own_store_menu_logic", "own_store_logic", "own_store_state", "screen_own_store_editor", "screen_own_store_details", "styles_own_store"].forEach((name) => assert.ok(index.includes(name), name));
  assert.match(read("src/screen_store_signup_status.js"), /href|#\/editar-loja"/);
  ["editar-loja-vazia", "editar-loja-cardapio", "editar-loja-dados", "loja-propria"].forEach((id) => assert.ok(read("tools/screen_patrol_logic.js").includes(id), id));
});

/* Regressões da revisão da Dona Lurdes (14/12, pacote 2). */
test("regression: editing the price of a product keeps its place in the group", () => {
  let store = newStore();
  ["X-Salada", "Coxinha", "Pastel"].forEach((name) => { store = M.addOwnProduct(store, product(name, "5,00", "Lanches")).store; });
  const edited = M.updateOwnProduct(store, "coxinha", { productName: "Coxinha", priceText: "6,50", sectionName: "Lanches" });
  assert.deepEqual(edited.store.sections[0].products.map((item) => item.productName), ["X-Salada", "Coxinha", "Pastel"]);
  assert.equal(edited.store.sections[0].products[1].priceCents, 650);
  assert.equal(M.updateOwnProduct(store, "coxinha", { productName: "pastel", priceText: "6,50", sectionName: "Lanches" }).code, "ERROR_PRODUCT_DUPLICATE");
});

test("regression: product form errors sit at the field, a pending removal can be cancelled, and the first steps follow the category", () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const editor = read("src/screen_own_store_editor.js");
  assert.match(editor, /placeSignupErrorAtField\(errorElement, fieldElement\)/);
  assert.match(editor, /remove-cancel/);
  assert.match(editor, /any other tap disarms a pending removal/);
  assert.match(editor, /signupState === "rejected"/);
  assert.match(read("src/screen_store_signup_status.js"), /OWN_STORE_EDITABLE_CATEGORIES\.indexOf\(signup\.categorySlug\)/);
});

test("multi-turn signup survives the original editor and a reload", () => {
  const weeklyHours = Object.fromEntries(O.OWN_STORE_DAY_KEYS.map((key,i)=>[key,i<5?[["08:00","12:00"],["14:00","18:00"]]:i===5?[["20:00","03:00"]]:[]]));
  const store=O.createOwnStoreFromSignup({...APPROVED,weeklyHours}).store;
  const input=DETAILS();
  for(const [day,turns] of Object.entries(weeklyHours)) if(turns.length) [input.days[day].opensAt,input.days[day].closesAt]=turns[0];
  assert.deepEqual(JSON.parse(JSON.stringify(O.updateOwnStoreDetails(store,input).store)).weeklyHours,weeklyHours);
  input.days.mon.closesAt="14:01";
  assert.equal(O.updateOwnStoreDetails(store,input).code,"ERROR_DETAILS_HOURS_INVALID");
});
