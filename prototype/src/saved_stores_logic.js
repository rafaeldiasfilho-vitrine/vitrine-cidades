"use strict";
/* "Minhas lojas" (pacote 3a, 14/12): the shops the resident saved on this device, with the latest app order of each so
   "pedir de novo" is one tap away. No account, no server: just a list of shop addresses. Pure functions. */

var SAVED_STORES_LIMIT = 30;

function cleanSavedSlugs(storedSlugs) {
  var seen = {};
  return (Array.isArray(storedSlugs) ? storedSlugs : []).filter(function (slug) {
    if (typeof slug !== "string" || slug === "" || seen[slug]) { return false; }
    seen[slug] = true;
    return true;
  }).slice(0, SAVED_STORES_LIMIT);
}

function isStoreSaved(savedSlugs, businessSlug) { return cleanSavedSlugs(savedSlugs).indexOf(businessSlug) !== -1; }

function toggleSavedStore(savedSlugs, businessSlug) {
  if (typeof businessSlug !== "string" || businessSlug === "") { return { code: "ERROR_SAVED_STORE_SLUG_MISSING", slugs: cleanSavedSlugs(savedSlugs) }; }
  var slugs = cleanSavedSlugs(savedSlugs);
  if (slugs.indexOf(businessSlug) !== -1) { return { code: "SUCCESS_STORE_UNSAVED", slugs: slugs.filter(function (slug) { return slug !== businessSlug; }) }; }
  if (slugs.length >= SAVED_STORES_LIMIT) { return { code: "ERROR_SAVED_STORES_LIMIT_REACHED", slugs: slugs }; }
  return { code: "SUCCESS_STORE_SAVED", slugs: slugs.concat(businessSlug) };
}

/* Newest saved first. A saved shop that left the vitrine is kept out of the list but not erased, in case it comes back. */
function buildMyStoresView(savedSlugs, businesses, appOrders) {
  var businessList = Array.isArray(businesses) ? businesses : [];
  var orders = (Array.isArray(appOrders) ? appOrders : []).slice().sort(function (first, second) { return second.placedAtMs - first.placedAtMs; });
  return cleanSavedSlugs(savedSlugs).slice().reverse().map(function (slug) {
    var business = businessList.find(function (candidate) { return candidate.businessSlug === slug; });
    if (!business) { return null; }
    var lastOrder = orders.find(function (order) { return order.businessSlug === slug; });
    return { business: business, lastOrderCode: lastOrder ? lastOrder.orderCode : "" };
  }).filter(Boolean);
}

/* Shops with an order on this device that are not saved yet: a one-tap way to keep them. */
function listOrderedUnsavedStores(savedSlugs, businesses, appOrders) {
  var saved = cleanSavedSlugs(savedSlugs);
  var seen = {};
  return (Array.isArray(appOrders) ? appOrders : []).map(function (order) { return order.businessSlug; }).filter(function (slug) {
    if (saved.indexOf(slug) !== -1 || seen[slug]) { return false; }
    seen[slug] = true;
    return (Array.isArray(businesses) ? businesses : []).some(function (business) { return business.businessSlug === slug; });
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { SAVED_STORES_LIMIT: SAVED_STORES_LIMIT, cleanSavedSlugs: cleanSavedSlugs, isStoreSaved: isStoreSaved, toggleSavedStore: toggleSavedStore,
    buildMyStoresView: buildMyStoresView, listOrderedUnsavedStores: listOrderedUnsavedStores };
}
