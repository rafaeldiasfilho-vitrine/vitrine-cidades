"use strict";
/* Home, "versão mais top" of the design canvas (16/12, test branch only): Entrega/Retirada on top, search, plantão strip,
   "Pedir de novo", categories with icons on a rail, offers of the day, open shops as whole links and the bag above the menu. */

var HOME_MODE_STORAGE_KEY = "vitrine-home-receive-mode";
var HOME_OPEN_LIST_LIMIT = 4;

function readHomeReceiveMode() {
  try { return normalizeHomeReceiveMode(window.sessionStorage.getItem(HOME_MODE_STORAGE_KEY)); } catch (storageError) { return "entrega"; }
}

function buildHomeIconSvg(pathData, sizePx) {
  return '<svg width="' + sizePx + '" height="' + sizePx + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + pathData + '"/></svg>';
}

function buildDutyBannerHtml() {
  var dutyResult = findPharmacyOnDutyForDate(getActiveDutyRoster(), new Date());
  if (dutyResult.code !== "SUCCESS_DUTY_FOUND") { return ""; }
  var dutyPharmacy = findDemoBusinessBySlug(dutyResult.pharmacySlug);
  if (!dutyPharmacy) { return ""; }
  var callAction = buildPharmacyCallAction(dutyPharmacy.phoneLine);
  var callButtonHtml = "";
  if (callAction.code === "SUCCESS_LINK_BUILT") { callButtonHtml = '<a class="call-button call-button-compact hv-outline-button" href="' + callAction.linkUrl + '">Ligar</a>'; }
  if (callAction.code === "SUCCESS_DEMO_CALL") { callButtonHtml = '<button type="button" class="call-button call-button-compact hv-outline-button" data-demo-call>Ligar</button>'; }
  /* One short strip: label, name and "Ligar". Address, week and when the roster was updated stay on #/farmacias. */
  return '<div class="duty-banner duty-banner-compact hv-duty"><span class="hv-duty-icon">' + buildHomeIconSvg("M9 3h6v6h6v6h-6v6H9v-6H3V9h6z", 18) + "</span>" +
    '<a class="duty-banner-link" href="#/farmacias"><span class="duty-banner-name">Plantão: ' + escapeHtmlText(dutyPharmacy.businessName) + "</span>" +
    '<span class="duty-banner-label">Farmácia de plantão hoje</span></a>' + callButtonHtml + "</div>";
}

/* Icons drawn per category (no emoji); a new category without an icon gets the shop bag. */
var HOME_CATEGORY_ICONS = {
  lanchonetes: "M4 11h16M5 11a7 7 0 0 1 14 0M4 15h16M5 15v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2",
  "comida-caseira": "M4 10h16v4a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6zM2 10h2M20 10h2M9 6c0-1 1-1 1-2M14 6c0-1 1-1 1-2",
  sorveterias: "M8 10a4 4 0 1 1 8 0M7.5 10h9L12 21z",
  japonesa: "M3 12h18a9 9 0 0 1-18 0zM14 3l-3 9M19 4l-6 8",
  farmacias: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",
  beleza: "M3 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0M8.1 8.1L20 20M8.1 15.9L20 4",
  oficinas: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z",
  engenharia: "M3 21L21 3M7 17l2 2M10 14l2 2M13 11l2 2M16 8l2 2",
  varejo: "M6 7h12l-1 13H7zM9 7a3 3 0 0 1 6 0"
};

function buildCategoryGridHtml() {
  return '<section class="hv-section" aria-labelledby="hv-cats-title"><h2 class="section-heading" id="hv-cats-title">Categorias</h2><div class="hv-rail hv-cat-rail">' +
    DEMO_CATEGORIES.map(function (category) {
      return '<a class="hv-cat" href="#/categoria/' + category.categorySlug + '"><span class="hv-cat-circle">' +
        buildHomeIconSvg(HOME_CATEGORY_ICONS[category.categorySlug] || HOME_CATEGORY_ICONS.varejo, 24) + "</span>" +
        '<span class="hv-cat-name">' + escapeHtmlText(category.categoryName) + "</span></a>";
    }).join("") + "</div></section>";
}

function buildStoreMarkHtml(business) {
  return '<span class="hv-mark store-color-fill" style="' + buildStoreColorStyle(business) + '" aria-hidden="true">' + escapeHtmlText(buildBusinessInitials(business.businessName)) + "</span>";
}

/* "Abertos agora": shops open now that work for the chosen way of receiving, as whole links; "Ver todas" shows the rest. */
function buildOpenNowListHtml(receiveMode) {
  var openBusinesses = filterBusinessesByReceiveMode(getAllDemoBusinesses().filter(function (business) { return getBusinessOpenStatusNow(business).isOpenNow; }), receiveMode);
  if (openBusinesses.length === 0) {
    return '<h2 class="section-heading">Abertos agora</h2><div class="empty-state">Nenhum comércio aberto para ' + (receiveMode === "entrega" ? "entrega" : "retirada") + " neste horário. Os cardápios dá para ver nas categorias acima.</div>";
  }
  var rowsHtml = openBusinesses.map(function (business, rowIndex) {
    return '<a class="hv-store" href="#/loja/' + escapeHtmlText(business.businessSlug) + '"' + (rowIndex >= HOME_OPEN_LIST_LIMIT ? " hidden data-hv-more" : "") + ">" +
      buildStoreMarkHtml(business) + '<span class="hv-store-body"><span class="hv-store-name">' + escapeHtmlText(business.businessName) + "</span>" +
      '<span class="hv-store-meta">' + escapeHtmlText(business.shortDescription) + "</span>" +
      '<span class="hv-store-meta">' + buildOpenStatusChipHtml(business) + "</span></span>" + buildHomeIconSvg("M9 6l6 6-6 6", 18) + "</a>";
  }).join("");
  var moreButtonHtml = openBusinesses.length > HOME_OPEN_LIST_LIMIT ? '<button type="button" class="hv-link-button" id="hv-see-all">Ver todas (' + openBusinesses.length + ")</button>" : "";
  return '<section class="hv-section hv-pad" aria-labelledby="hv-open-title"><div class="hv-section-head"><h2 class="section-heading" id="hv-open-title">Abertos agora</h2>' + moreButtonHtml + "</div>" +
    '<div class="hv-store-list">' + rowsHtml + "</div></section>";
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

function buildHomeHeaderHtml(receiveMode) {
  var modeButtonsHtml = HOME_RECEIVE_MODES.map(function (modeKey) {
    return '<button type="button" class="hv-mode-button" data-hv-mode="' + modeKey + '" aria-pressed="' + String(modeKey === receiveMode) + '">' + (modeKey === "entrega" ? "Entrega" : "Retirada") + "</button>";
  }).join("");
  return '<header class="hv-head"><div class="hv-head-row">' + buildCitySelectorButtonHtml() +
    '<div class="hv-mode" role="group" aria-label="Como receber">' + modeButtonsHtml + "</div></div>" +
    '<div><h1 class="home-city-name">Vitrine de ' + escapeHtmlText(DEMO_CITY.cityName) + "</h1>" +
    '<p class="hv-mode-line">' + (receiveMode === "entrega" ? "Lojas que entregam na sua casa" : "Lojas para retirar no balcão") + "</p></div>" +
    '<form class="hv-search" id="hv-search-form" role="search"><label for="hv-search-input">Buscar</label><span class="hv-search-field">' +
    buildHomeIconSvg("M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M20 20l-4-4", 18) +
    '<input id="hv-search-input" type="search" placeholder="Loja, prato ou produto" autocomplete="off" enterkeyhint="search"></span></form></header>';
}

function renderHomeScreen(screenRootElement) {
  var receiveMode = readHomeReceiveMode();
  screenRootElement.innerHTML = '<div class="hv-home">' + buildHomeHeaderHtml(receiveMode) +
    '<div class="home-content">' +
    buildDutyBannerHtml() + buildHomeReorderHtml() + buildCategoryGridHtml() + buildHomeOffersHtml() + buildOpenNowListHtml(receiveMode) +
    buildSuggestStoreLinkHtml("Não encontrou? Sugira um estabelecimento") +
    '<p class="home-session-links home-resident-links"><a href="#/minhas-lojas">Minhas lojas</a> · <a href="#/meus-pedidos">Meus pedidos</a> · <a href="#/privacidade">Privacidade e meus dados</a> · <a href="#/ajuda">Como funciona</a></p>' +
    buildHomeMerchantEntryHtml() +
    '<div class="demo-footer-note">Demonstração com comércios, preços e telefones fictícios.</div></div>' + buildHomeBagBarHtml() + "</div>";
  wireHomeScreen(screenRootElement);
}

function wireHomeScreen(screenRootElement) {
  var signOutButton = document.getElementById("home-sign-out");
  if (signOutButton) { signOutButton.addEventListener("click", function () { signOutOfDemo(); renderHomeScreen(screenRootElement); }); }
  screenRootElement.querySelectorAll("[data-hv-mode]").forEach(function (modeButton) {
    modeButton.addEventListener("click", function () {
      try { window.sessionStorage.setItem(HOME_MODE_STORAGE_KEY, modeButton.getAttribute("data-hv-mode")); } catch (storageError) { /* private mode: stays as is */ }
      renderHomeScreen(screenRootElement);
      var pressedButton = screenRootElement.querySelector('[data-hv-mode][aria-pressed="true"]');
      if (pressedButton) { pressedButton.focus(); }
    });
  });
  document.getElementById("hv-search-form").addEventListener("submit", function (submitEvent) {
    submitEvent.preventDefault();
    var trimmedQuery = document.getElementById("hv-search-input").value.trim();
    window.location.hash = trimmedQuery ? "#/buscar/" + encodeURIComponent(trimmedQuery) : "#/buscar";
  });
  var seeAllButton = document.getElementById("hv-see-all");
  if (seeAllButton) {
    seeAllButton.addEventListener("click", function () {
      screenRootElement.querySelectorAll("[data-hv-more]").forEach(function (rowElement) { rowElement.hidden = false; });
      seeAllButton.remove();
    });
  }
  wireHomeReorder(screenRootElement);
  wireCitySelector(screenRootElement);
}
