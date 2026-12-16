"use strict";
/* Home, "versão mais top" of the design canvas (16/12, test branch only): search on top, plantão card with address and phone,
   "Pedir de novo", categories with icons on a rail, offers of the day, open shops as whole links and the bag above the menu. */

var HOME_OPEN_LIST_LIMIT = 4;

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
  if (callAction.code === "SUCCESS_LINK_BUILT") { callButtonHtml = '<a class="call-button call-button-compact hv-solid-button" href="' + callAction.linkUrl + '">Ligar</a>'; }
  if (callAction.code === "SUCCESS_DEMO_CALL") { callButtonHtml = '<button type="button" class="call-button call-button-compact hv-solid-button" data-demo-call>Ligar</button>'; }
  /* Review of PR 67 (Rafael 16/12): the plantão card shows where it is and the number, not only the name and "Ligar". */
  return '<section class="duty-banner hv-duty" aria-labelledby="hv-duty-name"><div class="hv-duty-top"><span class="hv-duty-icon">' + buildHomeIconSvg("M9 3h6v6h6v6h-6v6H9v-6H3V9h6z", 18) + "</span>" +
    '<a class="duty-banner-link" href="#/farmacias"><span class="duty-banner-label">Farmácia de plantão hoje</span>' +
    '<span class="duty-banner-name" id="hv-duty-name">' + escapeHtmlText(dutyPharmacy.businessName) + "</span></a></div>" +
    '<p class="hv-duty-line">' + buildHomeIconSvg("M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5", 16) + escapeHtmlText(dutyPharmacy.addressLine) + "</p>" +
    '<p class="hv-duty-line">' + buildHomeIconSvg("M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2", 16) + escapeHtmlText(dutyPharmacy.phoneLine) + "</p>" +
    '<div class="hv-duty-actions">' + callButtonHtml + '<a class="hv-outline-button" href="' + buildGoogleMapsSearchLink(dutyPharmacy.addressLine) + '" target="_blank" rel="noopener">Como chegar</a></div></section>';
}

/* Icons in their own colours (review of PR 67): each part of the drawing has its colour, like the red cross of the pharmacy.
   Each entry is a list of [path, colour, filled]; a new category without an icon gets the shop bag. */
var HOME_CATEGORY_ICONS = {
  lanchonetes: [["M4 10a8 5 0 0 1 16 0z", "#E39B2D", true], ["M3.5 12.5c2 1.5 3-1 5 0s3 1 5 0 3-1 5 0 2 .5 2 0", "#43A047", false], ["M4 15h16v1.5H4z", "#7B4A2A", true], ["M4 18h16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z", "#E39B2D", true]],
  "comida-caseira": [["M4 10h16v4a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z", "#D35400", true], ["M2 10h2M20 10h2", "#D35400", false], ["M9 7c0-1 1-1.5 1-3M14 7c0-1 1-1.5 1-3", "#90A4AE", false]],
  sorveterias: [["M7 11.5h10L12 22z", "#D9A066", true], ["M6.5 11.5a5.5 5.5 0 1 1 11 0z", "#F06292", true], ["M12 4a1.2 1.2 0 1 0 0 .1", "#C62828", false]],
  japonesa: [["M3 12h18a9 9 0 0 1-18 0z", "#C62828", true], ["M14 3l-3 9M19 4l-6 8", "#8D6E63", false], ["M8 14h3v3H8zM13 14h3v3h-3z", "#FFFFFF", true]],
  farmacias: [["M9 3h6v6h6v6h-6v6H9v-6H3V9h6z", "#D32F2F", true]],
  beleza: [["M8.1 8.1L20 20M8.1 15.9L20 4", "#78909C", false], ["M3 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0", "#E91E63", false]],
  oficinas: [["M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z", "#607D8B", true]],
  engenharia: [["M2 17L17 2l5 5L7 22z", "#F9A825", true], ["M7 12l2 2M10 9l2 2M13 6l2 2", "#5D4037", false]],
  varejo: [["M5 8h14l-1 13H6z", "#3949AB", true], ["M9 8a3 3 0 0 1 6 0", "#FFB300", false]]
};

function buildCategoryIconSvg(iconParts) {
  return '<svg class="hv-cat-icon" width="32" height="32" viewBox="0 0 24 24" aria-hidden="true">' + iconParts.map(function (iconPart) {
    return '<path d="' + iconPart[0] + '" ' + (iconPart[2] ? 'fill="' + iconPart[1] + '" stroke="none"' : 'stroke="' + iconPart[1] + '"') + "/>";
  }).join("") + "</svg>";
}

function buildCategoryGridHtml() {
  return '<section class="hv-section" aria-labelledby="hv-cats-title"><h2 class="section-heading" id="hv-cats-title">Categorias</h2><div class="hv-rail hv-cat-rail">' +
    DEMO_CATEGORIES.map(function (category) {
      return '<a class="hv-cat" href="#/categoria/' + category.categorySlug + '"><span class="hv-cat-circle">' +
        buildCategoryIconSvg(HOME_CATEGORY_ICONS[category.categorySlug] || HOME_CATEGORY_ICONS.varejo) + "</span>" +
        '<span class="hv-cat-name">' + escapeHtmlText(category.categoryName) + "</span></a>";
    }).join("") + "</div></section>";
}

function buildStoreMarkHtml(business) {
  return '<span class="hv-mark store-color-fill" style="' + buildStoreColorStyle(business) + '" aria-hidden="true">' + escapeHtmlText(buildBusinessInitials(business.businessName)) + "</span>";
}

/* "Abertos agora": shops open now, as whole links; "Ver todas" shows the rest. */
function buildOpenNowListHtml() {
  var openBusinesses = getAllDemoBusinesses().filter(function (business) { return getBusinessOpenStatusNow(business).isOpenNow; });
  if (openBusinesses.length === 0) {
    return '<h2 class="section-heading">Abertos agora</h2><div class="empty-state">Nenhum comércio aberto neste horário. Os cardápios dá para ver nas categorias acima.</div>';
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

function buildHomeHeaderHtml() {
  return '<header class="hv-head"><div class="hv-head-row">' + buildCitySelectorButtonHtml() + "</div>" +
    '<div><h1 class="home-city-name">Vitrine de ' + escapeHtmlText(DEMO_CITY.cityName) + "</h1>" +
    '<p class="hv-subtitle">O comércio da cidade inteira na sua mão</p></div>' +
    '<form class="hv-search" id="hv-search-form" role="search"><label for="hv-search-input">Buscar</label><span class="hv-search-field">' +
    buildHomeIconSvg("M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M20 20l-4-4", 18) +
    '<input id="hv-search-input" type="search" placeholder="Loja, prato ou produto" autocomplete="off" enterkeyhint="search"></span></form></header>';
}

function renderHomeScreen(screenRootElement) {
  screenRootElement.innerHTML = '<div class="hv-home">' + buildHomeHeaderHtml() +
    '<div class="home-content">' +
    buildDutyBannerHtml() + buildHomeReorderHtml() + buildCategoryGridHtml() + buildHomeOffersHtml() + buildOpenNowListHtml() +
    buildSuggestStoreLinkHtml("Não encontrou? Sugira um estabelecimento") +
    '<p class="home-session-links home-resident-links"><a href="#/minhas-lojas">Minhas lojas</a> · <a href="#/meus-pedidos">Meus pedidos</a> · <a href="#/privacidade">Privacidade e meus dados</a> · <a href="#/ajuda">Como funciona</a></p>' +
    buildHomeMerchantEntryHtml() +
    '<div class="demo-footer-note">Demonstração com comércios, preços e telefones fictícios.</div></div>' + buildHomeBagBarHtml() + "</div>";
  wireHomeScreen(screenRootElement);
}

function wireHomeScreen(screenRootElement) {
  var signOutButton = document.getElementById("home-sign-out");
  if (signOutButton) { signOutButton.addEventListener("click", function () { signOutOfDemo(); renderHomeScreen(screenRootElement); }); }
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
