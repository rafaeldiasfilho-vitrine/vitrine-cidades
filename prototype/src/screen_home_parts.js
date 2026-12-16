"use strict";
/* Home pieces of the "versão mais top" (16/12): "Pedir de novo", offers of the day (what was left over today) and the bag bar. */

/* Last finished app order whose items are still on today's menu: one tap puts them back in the bag (spec 7.5, never sends). */
function findHomeReorderCandidate() {
  var finishedOrders = loadAppOrders().filter(isAppOrderClosed).sort(function (orderA, orderB) { return orderB.placedAtMs - orderA.placedAtMs; });
  for (var orderIndex = 0; orderIndex < finishedOrders.length; orderIndex += 1) {
    var business = findDemoBusinessBySlug(finishedOrders[orderIndex].businessSlug);
    if (business && planReorderFromAppOrder(finishedOrders[orderIndex], business).code === "SUCCESS_REORDER_PLANNED") { return { appOrder: finishedOrders[orderIndex], business: business }; }
  }
  return null;
}

function buildHomeReorderHtml() {
  var candidate = findHomeReorderCandidate();
  if (!candidate) { return ""; }
  var itemsText = candidate.appOrder.items.map(function (orderItem) { return orderItem.quantity + "× " + orderItem.productName; }).join(", ");
  return '<section class="hv-reorder" aria-label="Pedir de novo">' + buildStoreMarkHtml(candidate.business) +
    '<span class="hv-reorder-body"><span class="hv-reorder-kicker">Seu último pedido</span><span class="hv-reorder-items">' + escapeHtmlText(itemsText) + "</span>" +
    '<span class="hv-store-meta">' + escapeHtmlText(candidate.appOrder.businessName) + "</span></span>" +
    '<button type="button" class="hv-solid-button" id="hv-reorder-button" data-order-code="' + escapeHtmlText(candidate.appOrder.orderCode) + '">Pedir de novo</button></section>';
}

function wireHomeReorder(screenRootElement) {
  var reorderButton = screenRootElement.querySelector("#hv-reorder-button");
  if (!reorderButton) { return; }
  reorderButton.addEventListener("click", function () {
    var appOrder = findAppOrderByCode(reorderButton.getAttribute("data-order-code"));
    if (appOrder) { handleReorderClick(appOrder); }
  });
}

/* "Ofertas do dia": the bags shops put up with what was left over today. Real prices only, no invented discount. */
function buildHomeOffersHtml() {
  var offerRows = getAllDemoBusinesses().map(function (business) {
    return { business: business, offerResult: resolveLeftoverOfferNow(business) };
  }).filter(function (offerRow) { return offerRow.offerResult.code === "SUCCESS_OFFER_ACTIVE"; });
  if (offerRows.length === 0) { return ""; }
  return '<section class="hv-section" aria-labelledby="hv-offers-title"><div class="hv-section-head hv-pad"><h2 class="section-heading" id="hv-offers-title">Ofertas do dia</h2>' +
    (offerRows.length > 1 ? '<span class="hv-hint">arraste para o lado</span>' : "") + "</div>" +
    '<div class="hv-rail hv-offer-rail">' + offerRows.map(function (offerRow) {
      var offer = offerRow.offerResult.offer;
      return '<article class="hv-offer"><span class="hv-offer-cover store-color-fill" style="' + buildStoreColorStyle(offerRow.business) + '" aria-hidden="true">' +
        escapeHtmlText(buildBusinessInitials(offerRow.business.businessName)) + '<span class="hv-offer-tag">Sobrou hoje</span></span>' +
        '<span class="hv-offer-body"><span class="hv-store-name">' + escapeHtmlText(offer.contentText) + "</span>" +
        '<span class="hv-store-meta">' + escapeHtmlText(offerRow.business.businessName) + "</span>" +
        '<span class="hv-offer-foot"><span><span class="hv-offer-price">' + formatPriceCentsAsBRL(offer.priceCents) + "</span>" +
        '<span class="hv-store-meta">' + offer.quantityLeft + (offer.quantityLeft === 1 ? " sacola" : " sacolas") + " · até as " + escapeHtmlText(offerRow.offerResult.pickupUntilLabel) + "</span></span>" +
        '<a class="hv-outline-button" href="#/loja/' + escapeHtmlText(offerRow.business.businessSlug) + '" aria-label="Ver ' + escapeHtmlText(offer.contentText) + " na loja " + escapeHtmlText(offerRow.business.businessName) + '">Ver loja</a></span></span></article>';
    }).join("") + "</div></section>";
}

/* Bag with count and total right above the menu, only when something is in it. */
function buildHomeBagBarHtml() {
  var itemsCount = countCartItems(CURRENT_CART_STATE);
  if (itemsCount === 0) { return ""; }
  return '<a class="hv-bag-bar" href="#/carrinho"><span class="hv-bag-left"><span class="hv-bag-count">' + itemsCount + "</span>Ver sacola</span>" +
    "<span>" + formatPriceCentsAsBRL(calculateCartSubtotalCents(CURRENT_CART_STATE)) + "</span></a>";
}
