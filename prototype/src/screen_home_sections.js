"use strict";
/* Home white sheet: "Abertos agora" (cards or list, the choice kept on this device), "Categorias" with the "Todas"
   dialog, and "Ofertas do dia" (listDailyOffers in home_context_logic.js). */

var HOME_OPEN_VIEW_STORAGE_KEY = "vitrine-home-open-view";

function readHomeOpenView() {
  try { return window.localStorage.getItem(HOME_OPEN_VIEW_STORAGE_KEY) === "list" ? "list" : "cards"; } catch (storageError) { return "cards"; }
}

function saveHomeOpenView(viewName) {
  try { window.localStorage.setItem(HOME_OPEN_VIEW_STORAGE_KEY, viewName); } catch (storageError) { /* private mode: the choice lasts this visit */ }
}

function buildHomeInitialsHtml(business) {
  return '<span class="hc-initials" style="background:' + pickHomeStorePastel(business) + '" aria-hidden="true">' +
    escapeHtmlText(buildHomeStoreInitials(business.businessName)) + "</span>";
}

function readHomeCategoryName(categorySlug) {
  var category = DEMO_CATEGORIES.find(function (candidate) { return candidate.categorySlug === categorySlug; });
  return category ? category.categoryName : "";
}

function buildOpenNowListHtml() {
  var openBusinesses = getAllDemoBusinesses().filter(function (business) { return getBusinessOpenStatusNow(business).isOpenNow; });
  var viewName = readHomeOpenView();
  var toggleHtml = '<div class="hc-view-toggle" role="group" aria-label="Ver abertos como">' +
    '<button type="button" data-open-view="cards" aria-pressed="' + (viewName === "cards") + '">Cartões</button>' +
    '<button type="button" data-open-view="list" aria-pressed="' + (viewName === "list") + '">Lista</button></div>';
  var headHtml = '<div class="hc-section-head"><h2 class="section-heading" id="hc-open-title">Abertos agora</h2>' + toggleHtml + "</div>";
  if (openBusinesses.length === 0) {
    return '<section class="hc-section hc-open-section" aria-labelledby="hc-open-title">' + headHtml +
      '<div class="empty-state">Nenhum comércio aberto neste horário. Os cardápios dá para ver nas categorias.</div></section>';
  }
  var itemsHtml = openBusinesses.map(function (business) {
    var openStatus = getBusinessOpenStatusNow(business);
    var untilText = openStatus.isOnDuty ? "de plantão" : String(openStatus.closesLabel || "").replace(/^fecha às /, "até ");
    return '<li><a class="hc-open-item" href="#/loja/' + escapeHtmlText(business.businessSlug) + '">' + buildHomeInitialsHtml(business) +
      '<span class="hc-open-name">' + escapeHtmlText(business.businessName) + "</span>" +
      '<span class="hc-open-type">' + escapeHtmlText(readHomeCategoryName(business.categorySlug)) + "</span>" +
      '<span class="hc-open-meta"><span class="hc-open-badge">Aberto</span> <span class="hc-open-until">' + escapeHtmlText(untilText) + "</span></span></a></li>";
  }).join("");
  return '<section class="hc-section hc-open-section" aria-labelledby="hc-open-title">' + headHtml +
    '<ul class="hc-open" id="hc-open" data-view="' + viewName + '">' + itemsHtml + "</ul></section>";
}

function buildHomeCategoryTileHtml(category) {
  return '<a class="hc-category" href="#/categoria/' + escapeHtmlText(category.categorySlug) + '">' +
    '<span class="hc-category-icon" aria-hidden="true">' + category.categoryEmoji + "</span><span>" + escapeHtmlText(category.categoryName) + "</span></a>";
}

function buildHomeCategoriesHtml() {
  return '<section class="hc-section hc-categories-section" aria-labelledby="hc-categories-title"><h2 class="section-heading" id="hc-categories-title">Categorias</h2>' +
    '<div class="hc-categories">' + DEMO_CATEGORIES.map(buildHomeCategoryTileHtml).join("") +
    '<button type="button" class="hc-category hc-category-all" id="hc-all-categories" aria-haspopup="dialog"><span class="hc-category-icon" aria-hidden="true">+</span><span>Todas</span></button>' +
    "</div></section>";
}

function buildHomeOffersHtml() {
  var offers = listDailyOffers(getAllDemoBusinesses(), new Date()).offers;
  var cardsHtml = offers.map(function (offer) {
    var business = findDemoBusinessBySlug(offer.businessSlug) || offer;
    return '<li><a class="hc-offer" href="#/loja/' + escapeHtmlText(offer.businessSlug) + "/" + escapeHtmlText(offer.productSlug) + '">' +
      '<span class="hc-offer-cover" style="background:' + pickHomeStorePastel(business) + '"><span class="hc-offer-initials" aria-hidden="true">' +
      escapeHtmlText(buildHomeStoreInitials(offer.businessName)) + '</span><span class="hc-offer-badge">Oferta do dia</span></span>' +
      '<span class="hc-offer-name">' + escapeHtmlText(offer.productName) + '</span><span class="hc-offer-store">' + escapeHtmlText(offer.businessName) + "</span>" +
      '<span class="hc-offer-prices"><span class="hc-offer-price">' + formatPriceCentsAsBRL(offer.toCents) + "</span> " +
      '<s class="hc-offer-old"><span class="visually-hidden">antes </span>' + formatPriceCentsAsBRL(offer.fromCents) + "</s></span></a></li>";
  }).join("");
  var bodyHtml = offers.length === 0 ? '<div class="empty-state">Nenhuma oferta do dia nas lojas abertas agora.</div>'
    : '<div class="hc-rail-wrap"><button type="button" class="hc-rail-arrow" data-rail-step="-1" aria-label="Ofertas anteriores"><span aria-hidden="true">‹</span></button>' +
      '<ul class="hc-offers" id="hc-offers">' + cardsHtml + "</ul>" +
      '<button type="button" class="hc-rail-arrow" data-rail-step="1" aria-label="Mais ofertas"><span aria-hidden="true">›</span></button></div>';
  return '<section class="hc-section hc-offers-section" aria-labelledby="hc-offers-title"><h2 class="section-heading" id="hc-offers-title">Ofertas do dia</h2>' +
    '<p class="hc-section-sub">Arraste para o lado e veja todas</p>' + bodyHtml + "</section>";
}

function openHomeAllCategoriesDialog(openerElement) {
  var overlayElement = document.createElement("div");
  overlayElement.className = "sheet-overlay hc-all-overlay";
  overlayElement.innerHTML = '<div class="product-sheet hc-all-sheet" role="dialog" aria-modal="true" aria-labelledby="hc-all-title">' +
    '<div class="sheet-head"><h2 class="sheet-title" id="hc-all-title" tabindex="-1">Todas as categorias</h2>' +
    '<button type="button" class="hc-all-close" id="hc-all-close">Fechar</button></div>' +
    '<div class="hc-all-grid">' + DEMO_CATEGORIES.map(buildHomeCategoryTileHtml).join("") + "</div></div>";
  document.body.appendChild(overlayElement);
  document.body.classList.add("sheet-open");
  function closeDialog(returnFocus) {
    document.removeEventListener("keydown", onKeydown);
    overlayElement.remove();
    document.body.classList.remove("sheet-open");
    if (returnFocus && openerElement && openerElement.isConnected) { openerElement.focus(); }
  }
  function onKeydown(keyEvent) {
    if (keyEvent.key === "Escape") { closeDialog(true); return; }
    if (keyEvent.key !== "Tab") { return; }
    var focusableElements = Array.prototype.slice.call(overlayElement.querySelectorAll("a[href], button"));
    var targetIndex = pickFocusTrapTargetIndex(focusableElements.length, focusableElements.indexOf(document.activeElement), keyEvent.shiftKey);
    if (targetIndex !== -1) { keyEvent.preventDefault(); focusableElements[targetIndex].focus(); }
  }
  document.addEventListener("keydown", onKeydown);
  overlayElement.addEventListener("click", function (clickEvent) {
    if (clickEvent.target === overlayElement) { closeDialog(true); return; }
    if (clickEvent.target.closest("a[href]")) { closeDialog(false); }
  });
  overlayElement.querySelector("#hc-all-close").addEventListener("click", function () { closeDialog(true); });
  registerRouteCleanup(function () { if (overlayElement.isConnected) { closeDialog(false); } });
  overlayElement.querySelector("#hc-all-title").focus();
}

function wireHomeSections(screenRootElement) {
  var openList = screenRootElement.querySelector("#hc-open");
  screenRootElement.querySelectorAll("[data-open-view]").forEach(function (toggleButton) {
    toggleButton.addEventListener("click", function () {
      var viewName = toggleButton.getAttribute("data-open-view");
      saveHomeOpenView(viewName);
      if (openList) { openList.setAttribute("data-view", viewName); }
      screenRootElement.querySelectorAll("[data-open-view]").forEach(function (otherButton) {
        otherButton.setAttribute("aria-pressed", String(otherButton === toggleButton));
      });
    });
  });
  var allButton = screenRootElement.querySelector("#hc-all-categories");
  if (allButton) { allButton.addEventListener("click", function () { openHomeAllCategoriesDialog(allButton); }); }
  var offersRail = screenRootElement.querySelector("#hc-offers");
  screenRootElement.querySelectorAll("[data-rail-step]").forEach(function (arrowButton) {
    arrowButton.addEventListener("click", function () {
      if (offersRail) { offersRail.scrollBy({ left: Number(arrowButton.getAttribute("data-rail-step")) * 266, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
    });
  });
}
