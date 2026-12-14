"use strict";
/* Menu editor rules for a store the merchant registered (pacote 2, 14/12): add, edit, hide, mark sold out, reorder, remove.
   Every function takes the store and returns a new one with a code; nothing here touches the screen or the storage. */

var ownMenuDeps = (typeof module !== "undefined" && module.exports) ? {
  parseBrlPriceToCents: require("./merchant_demo_logic.js").parseBrlPriceToCents,
  normalizeSearchText: require("./price_comparison_logic.js").normalizeSearchText
} : { parseBrlPriceToCents: parseBrlPriceToCents, normalizeSearchText: normalizeSearchText };

var OWN_STORE_PRODUCT_LIMIT = 30; /* plano Grátis (MERCHANT_PLAN_PRODUCT_LIMITS.free) */
var OWN_STORE_DEFAULT_SECTION = "Cardápio";

function cleanOwnText(anyText, maxLength) { return String(anyText == null ? "" : anyText).replace(/\s+/g, " ").trim().slice(0, maxLength); }

function listOwnStoreProducts(store) {
  return (store && Array.isArray(store.sections) ? store.sections : []).reduce(function (all, section) { return all.concat(section.products); }, []);
}

function validateOwnProductInput(productInput) {
  var input = productInput || {};
  var productName = cleanOwnText(input.productName, 60);
  if (productName.length < 2) { return { code: "ERROR_PRODUCT_NAME_MISSING" }; }
  var priceCents = ownMenuDeps.parseBrlPriceToCents(String(input.priceText == null ? "" : input.priceText));
  if (priceCents === null || priceCents <= 0) { return { code: "ERROR_PRODUCT_PRICE_INVALID" }; }
  var sectionName = cleanOwnText(input.sectionName, 30) || OWN_STORE_DEFAULT_SECTION;
  if (sectionName.length < 2) { return { code: "ERROR_PRODUCT_SECTION_INVALID" }; }
  return { code: "SUCCESS_PRODUCT_VALID", product: { productName: productName, productDescription: cleanOwnText(input.productDescription, 120), priceCents: priceCents }, sectionName: sectionName };
}

function buildOwnProductSlug(productName, takenSlugs) {
  var baseSlug = ownMenuDeps.normalizeSearchText(productName).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "produto";
  var candidate = baseSlug;
  var suffix = 2;
  while (takenSlugs.indexOf(candidate) !== -1) { candidate = baseSlug + "-" + suffix; suffix += 1; }
  return candidate;
}

function cloneOwnStore(store) { return JSON.parse(JSON.stringify(store)); }

function findOwnProductPlace(store, productSlug) {
  for (var sectionIndex = 0; sectionIndex < store.sections.length; sectionIndex += 1) {
    var productIndex = store.sections[sectionIndex].products.findIndex(function (product) { return product.productSlug === productSlug; });
    if (productIndex !== -1) { return { sectionIndex: sectionIndex, productIndex: productIndex }; }
  }
  return null;
}

function hasSameNameInSection(section, productName, exceptSlug) {
  var wanted = ownMenuDeps.normalizeSearchText(productName);
  return section.products.some(function (product) { return product.productSlug !== exceptSlug && ownMenuDeps.normalizeSearchText(product.productName) === wanted; });
}

function addOwnProduct(store, productInput) {
  var validation = validateOwnProductInput(productInput);
  if (validation.code !== "SUCCESS_PRODUCT_VALID") { return { code: validation.code, store: store }; }
  if (listOwnStoreProducts(store).length >= OWN_STORE_PRODUCT_LIMIT) { return { code: "ERROR_PRODUCT_LIMIT_REACHED", store: store, productLimit: OWN_STORE_PRODUCT_LIMIT }; }
  var next = cloneOwnStore(store);
  var section = next.sections.find(function (candidate) { return candidate.sectionName === validation.sectionName; });
  if (!section) { section = { sectionName: validation.sectionName, products: [] }; next.sections.push(section); }
  if (hasSameNameInSection(section, validation.product.productName, "")) { return { code: "ERROR_PRODUCT_DUPLICATE", store: store }; }
  var slug = buildOwnProductSlug(validation.product.productName, listOwnStoreProducts(next).map(function (product) { return product.productSlug; }));
  section.products.push(Object.assign({ productSlug: slug, soldOut: false, hidden: false }, validation.product));
  return { code: "SUCCESS_PRODUCT_ADDED", store: next, productSlug: slug };
}

function updateOwnProduct(store, productSlug, productInput) {
  var place = findOwnProductPlace(store, productSlug);
  if (!place) { return { code: "ERROR_PRODUCT_NOT_FOUND", store: store }; }
  var validation = validateOwnProductInput(productInput);
  if (validation.code !== "SUCCESS_PRODUCT_VALID") { return { code: validation.code, store: store }; }
  var next = cloneOwnStore(store);
  /* Same group: change in place, so editing a price never reorders the menu (Dona Lurdes 14/12). */
  if (next.sections[place.sectionIndex].sectionName === validation.sectionName) {
    var sameGroupSection = next.sections[place.sectionIndex];
    if (hasSameNameInSection(sameGroupSection, validation.product.productName, productSlug)) { return { code: "ERROR_PRODUCT_DUPLICATE", store: store }; }
    Object.assign(sameGroupSection.products[place.productIndex], validation.product);
    return { code: "SUCCESS_PRODUCT_UPDATED", store: next };
  }
  var current = next.sections[place.sectionIndex].products.splice(place.productIndex, 1)[0];
  var section = next.sections.find(function (candidate) { return candidate.sectionName === validation.sectionName; });
  if (!section) { section = { sectionName: validation.sectionName, products: [] }; next.sections.push(section); }
  if (hasSameNameInSection(section, validation.product.productName, productSlug)) { return { code: "ERROR_PRODUCT_DUPLICATE", store: store }; }
  section.products.push(Object.assign(current, validation.product));
  next.sections = next.sections.filter(function (candidate) { return candidate.products.length > 0; });
  return { code: "SUCCESS_PRODUCT_UPDATED", store: next };
}

function setOwnProductFlag(store, productSlug, flagName, flagValue) {
  var place = findOwnProductPlace(store, productSlug);
  if (!place || (flagName !== "soldOut" && flagName !== "hidden")) { return { code: "ERROR_PRODUCT_NOT_FOUND", store: store }; }
  var next = cloneOwnStore(store);
  next.sections[place.sectionIndex].products[place.productIndex][flagName] = Boolean(flagValue);
  return { code: "SUCCESS_PRODUCT_FLAG_SET", store: next };
}

function removeOwnProduct(store, productSlug) {
  var place = findOwnProductPlace(store, productSlug);
  if (!place) { return { code: "ERROR_PRODUCT_NOT_FOUND", store: store }; }
  var next = cloneOwnStore(store);
  next.sections[place.sectionIndex].products.splice(place.productIndex, 1);
  next.sections = next.sections.filter(function (section) { return section.products.length > 0; });
  return { code: "SUCCESS_PRODUCT_REMOVED", store: next };
}

/* direction -1 = up, +1 = down, inside the same section. At the edge nothing moves. */
function moveOwnProduct(store, productSlug, direction) {
  var place = findOwnProductPlace(store, productSlug);
  if (!place || (direction !== -1 && direction !== 1)) { return { code: "ERROR_PRODUCT_NOT_FOUND", store: store }; }
  var list = store.sections[place.sectionIndex].products;
  var target = place.productIndex + direction;
  if (target < 0 || target >= list.length) { return { code: "SUCCESS_PRODUCT_AT_EDGE", store: store }; }
  var next = cloneOwnStore(store);
  var nextList = next.sections[place.sectionIndex].products;
  var moved = nextList.splice(place.productIndex, 1)[0];
  nextList.splice(target, 0, moved);
  return { code: "SUCCESS_PRODUCT_MOVED", store: next };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    OWN_STORE_PRODUCT_LIMIT: OWN_STORE_PRODUCT_LIMIT, OWN_STORE_DEFAULT_SECTION: OWN_STORE_DEFAULT_SECTION, listOwnStoreProducts: listOwnStoreProducts,
    validateOwnProductInput: validateOwnProductInput, addOwnProduct: addOwnProduct, updateOwnProduct: updateOwnProduct,
    setOwnProductFlag: setOwnProductFlag, removeOwnProduct: removeOwnProduct, moveOwnProduct: moveOwnProduct, cleanOwnText: cleanOwnText
  };
}
