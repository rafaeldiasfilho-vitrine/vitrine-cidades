"use strict";
/* Home "contextual" (pedido de 17/12): blue top with the highlights of the moment (screen_home_hero.js), then a white
   sheet with search, shops open now, categories and today's offers (screen_home_sections.js). On a computer a side
   column adds the plantão card and the bag summary. The "Ver sacola" bar on the phone is the app-wide #cart-bar. */

/* Plantão card with "Ligar" and "Como chegar". placeKey "phone": right under the search, inside the first screen of a
   390 px phone (Dot 22/12: "Ligar" fell below the fold); "side": the computer's side column. Only one shows per layout. */
function buildHomeDutySideHtml(placeKey) {
  var dutyResult = findPharmacyOnDutyForDate(getActiveDutyRoster(), new Date());
  if (dutyResult.code !== "SUCCESS_DUTY_FOUND") { return ""; }
  var dutyPharmacy = findDemoBusinessBySlug(dutyResult.pharmacySlug);
  if (!dutyPharmacy) { return ""; }
  var callAction = buildPharmacyCallAction(dutyPharmacy.phoneLine);
  var callButtonHtml = "";
  if (callAction.code === "SUCCESS_LINK_BUILT") { callButtonHtml = '<a class="hc-side-button" href="' + callAction.linkUrl + '">Ligar</a>'; }
  if (callAction.code === "SUCCESS_DEMO_CALL") { callButtonHtml = '<button type="button" class="hc-side-button" data-demo-call>Ligar</button>'; }
  var directionsHtml = dutyPharmacy.addressLine ? '<a class="hc-side-button hc-side-button-ghost" href="' + escapeHtmlText(buildGoogleMapsSearchLink(dutyPharmacy.addressLine)) +
    '" target="_blank" rel="noopener">Como chegar</a>' : "";
  var titleId = "hc-duty-title-" + placeKey;
  return '<section class="hc-side-card hc-duty-card hc-duty-' + placeKey + '" aria-labelledby="' + titleId + '"><span class="hc-side-label">Farmácia de plantão hoje</span>' +
    '<h2 class="hc-side-title" id="' + titleId + '">' + escapeHtmlText(dutyPharmacy.businessName) + "</h2>" +
    '<p class="hc-side-text">' + escapeHtmlText(dutyPharmacy.addressLine || "") + "<br>" + escapeHtmlText(dutyPharmacy.phoneLine || "") + "</p>" +
    '<div class="hc-side-actions">' + callButtonHtml + directionsHtml + '<a class="hc-side-link" href="#/farmacias">Ver escala</a></div></section>';
}

function buildHomeBagSideHtml() {
  var itemsCount = countCartItems(CURRENT_CART_STATE);
  if (itemsCount === 0) {
    return '<section class="hc-side-card hc-bag-card" aria-labelledby="hc-bag-title"><h2 class="hc-side-title" id="hc-bag-title">Sua sacola</h2>' +
      '<p class="hc-side-text">Está vazia. Escolha numa loja aberta.</p></section>';
  }
  return '<section class="hc-side-card hc-bag-card" aria-labelledby="hc-bag-title"><h2 class="hc-side-title" id="hc-bag-title">Sua sacola</h2>' +
    '<p class="hc-side-text">' + itemsCount + (itemsCount === 1 ? " item" : " itens") + " · " + formatPriceCentsAsBRL(calculateCartSubtotalCents(CURRENT_CART_STATE)) + "</p>" +
    '<a class="hc-side-button" href="#/carrinho">Ver sacola</a></section>';
}

function buildHomeSearchHtml() {
  return '<form class="hc-search" id="hc-search-form" role="search"><label class="hc-search-label" for="hc-search-input">Buscar</label>' +
    '<span class="hc-search-field"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>' +
    '<input id="hc-search-input" type="search" placeholder="Loja ou prato" autocomplete="off" enterkeyhint="search"></span></form>';
}

/* Shop tools stay out of the resident's home: they show up only after signing in (Rafael 14/12, "esconder atalhos"). */
function buildHomeMerchantEntryHtml() {
  var session = loadActiveLoginSession();
  if (!session) {
    return '<div class="home-merchant-entry"><a class="ghost-button home-merchant-button" href="#/seu-comercio">Tem um comércio? Coloque sua loja aqui</a>' +
      '<p class="home-session-links">Já tem loja? <a href="#/entrar">Entrar</a></p></div>';
  }
  var toolLinks = session.roleKey === "manager"
    ? '<a href="#/gestor">Painel do gestor</a> · <a href="#/cadastrar-loja">Cadastrar loja com o comerciante</a>'
    : '<a href="#/dono">Painel do dono</a> · <a href="#/editar-loja">Meu cardápio</a> · <a href="#/planos">Planos</a> · <a href="#/divulgar">Folheto com QR</a> · <a href="#/o-que-voce-paga">O que a loja paga</a>';
  return '<div class="home-merchant-entry"><p class="home-session-links home-session-line">Entrou como ' + (session.roleKey === "manager" ? "gestor" : escapeHtmlText(session.businessName)) +
    '. <button type="button" class="home-sign-out-button" id="home-sign-out">Sair</button></p><p class="home-session-links">' + toolLinks + '</p></div>';
}

function renderHomeScreen(screenRootElement) {
  var highlights = pickHomeHighlights(getAllDemoBusinesses(), getActiveDutyRoster(), CURRENT_CART_STATE, new Date()).highlights;
  screenRootElement.innerHTML = '<div class="hc-home">' + buildHomeHeroHtml(highlights) +
    '<div class="hc-sheet">' + buildHomeSearchHtml() + buildHomeDutySideHtml("phone") +
    '<div class="hc-columns"><div class="hc-main">' +
    buildOpenNowListHtml() + buildHomeCategoriesHtml() + buildHomeOffersHtml() + buildCityLeftoversHtml() + "</div>" +
    '<aside class="hc-side" aria-label="Plantão e sacola">' + buildHomeDutySideHtml("side") + buildHomeBagSideHtml() + "</aside></div>" +
    '<div class="home-content hc-footer">' + buildSuggestStoreLinkHtml("Não encontrou? Sugira um estabelecimento") +
    '<p class="home-session-links home-resident-links"><a href="#/minhas-lojas">Minhas lojas</a> · <a href="#/meus-pedidos">Meus pedidos</a> · <a href="#/cartoes">Cartões na wallet</a> · <a href="#/privacidade">Privacidade e meus dados</a> · <a href="#/ajuda">Como funciona</a></p>' +
    buildHomeMerchantEntryHtml() +
    '<div class="demo-footer-note">Demonstração com comércios, preços e telefones fictícios.</div></div></div></div>';
  var signOutButton = document.getElementById("home-sign-out");
  if (signOutButton) { signOutButton.addEventListener("click", function () { signOutOfDemo(); renderHomeScreen(screenRootElement); }); }
  screenRootElement.querySelector("#hc-search-form").addEventListener("submit", function (submitEvent) {
    submitEvent.preventDefault();
    var trimmedQuery = screenRootElement.querySelector("#hc-search-input").value.trim();
    window.location.hash = trimmedQuery ? "#/buscar/" + encodeURIComponent(trimmedQuery) : "#/buscar";
  });
  wireCitySelector(screenRootElement);
  wireHomeHero(screenRootElement, highlights);
  wireHomeSections(screenRootElement);
}
