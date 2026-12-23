"use strict";
/* #/minhas-lojas and the "Salvar loja" button on a shop page (pacote 3a). */

function buildSaveStoreButtonHtml(business) {
  var isSaved = isStoreSaved(loadSavedStores(), business.businessSlug);
  return '<button type="button" class="ghost-button store-save-button" id="store-save-button" aria-pressed="' + isSaved + '">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5 4.6 13.3a4.6 4.6 0 0 1 6.5-6.5l.9.9.9-.9a4.6 4.6 0 0 1 6.5 6.5Z"' + (isSaved ? ' fill="currentColor"' : "") + "/></svg>" +
    (isSaved ? "Loja salva" : "Salvar loja") + "</button>";
}

function wireSaveStoreButton(screenRootElement, business) {
  var saveButton = screenRootElement.querySelector("#store-save-button");
  if (!saveButton) { return; }
  saveButton.addEventListener("click", function () {
    var result = toggleSavedStoreOnDevice(business.businessSlug);
    if (result.code === "ERROR_SAVED_STORES_LIMIT_REACHED") { showToastMessage("Você já salvou 30 lojas. Tire uma para salvar esta."); return; }
    var isSaved = result.code === "SUCCESS_STORE_SAVED";
    saveButton.outerHTML = buildSaveStoreButtonHtml(business);
    wireSaveStoreButton(screenRootElement, business);
    screenRootElement.querySelector("#store-save-button").focus();
    showToastMessage(isSaved ? "Loja salva em “Minhas lojas”." : "Loja tirada de “Minhas lojas”.");
  });
}

function buildMyStoreCardHtml(view) {
  var business = view.business;
  var orderLink = view.lastOrderCode && !PILOT_MODE ? '<a class="ghost-button my-store-action" href="#/pedido/' + escapeHtmlText(view.lastOrderCode) + '">Ver último pedido e pedir de novo</a>' : "";
  return '<li class="my-store-card">' + buildBusinessRowHtml(business) + '<div class="my-store-actions">' + orderLink +
    '<button type="button" class="ghost-button my-store-action" data-unsave-store="' + escapeHtmlText(business.businessSlug) + '" aria-label="Tirar ' + escapeHtmlText(business.businessName) + ' de Minhas lojas">Tirar da lista</button></div></li>';
}

function renderMyStoresScreen(screenRootElement) {
  var businesses = getAllDemoBusinesses();
  var appOrders = loadAppOrders();
  var savedSlugs = loadSavedStores();
  var views = buildMyStoresView(savedSlugs, businesses, appOrders);
  var suggestionSlugs = listOrderedUnsavedStores(savedSlugs, businesses, appOrders);
  var suggestionsHtml = suggestionSlugs.length === 0 ? "" : '<h2 class="section-heading">Você pediu e ainda não salvou</h2><div class="my-store-suggestions">' + suggestionSlugs.map(function (slug) {
    var business = findDemoBusinessBySlug(slug);
    return '<button type="button" class="ghost-button" data-save-store="' + escapeHtmlText(slug) + '">Salvar ' + escapeHtmlText(business.businessName) + "</button>";
  }).join("") + "</div>";
  screenRootElement.innerHTML = '<div class="screen-header"><a class="back-button" href="#/" aria-label="Voltar">←</a><h1 class="screen-title">Minhas lojas</h1></div>' +
    (views.length === 0 ? '<div class="empty-state"><div class="empty-state-emoji" aria-hidden="true">♡</div>Nenhuma loja salva ainda.<br>Abra uma loja e toque em “Salvar loja” para achar rápido depois.</div><a class="primary-button empty-state-action" href="#/">Ver comércios</a>'
      : '<ul class="my-store-list">' + views.map(buildMyStoreCardHtml).join("") + "</ul>") + suggestionsHtml +
    '<div class="demo-footer-note">As lojas salvas ficam só neste aparelho e você apaga quando quiser.<br><a class="signup-inline-link" href="#/privacidade">Privacidade e meus dados</a></div>';
  screenRootElement.querySelectorAll("[data-unsave-store],[data-save-store]").forEach(function (storeButton) {
    storeButton.addEventListener("click", function () {
      toggleSavedStoreOnDevice(storeButton.getAttribute("data-unsave-store") || storeButton.getAttribute("data-save-store"));
      renderMyStoresScreen(screenRootElement);
    });
  });
}
