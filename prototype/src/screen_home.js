"use strict";
/* Home: header with search, on-duty pharmacy line, categories, open now, leftovers, one way in for shop owners. */

function buildDutyBannerHtml() {
  var dutyResult = findPharmacyOnDutyForDate(getActiveDutyRoster(), new Date());
  if (dutyResult.code !== "SUCCESS_DUTY_FOUND") { return ""; }
  var dutyPharmacy = findDemoBusinessBySlug(dutyResult.pharmacySlug);
  if (!dutyPharmacy) { return ""; }
  var callAction = buildPharmacyCallAction(dutyPharmacy.phoneLine);
  var callButtonHtml = "";
  if (callAction.code === "SUCCESS_LINK_BUILT") { callButtonHtml = '<a class="call-button call-button-compact" href="' + callAction.linkUrl + '">Ligar</a>'; }
  if (callAction.code === "SUCCESS_DEMO_CALL") { callButtonHtml = '<button type="button" class="call-button call-button-compact" data-demo-call>Ligar</button>'; }
  /* One line on the home (12/12): label, name and "Ligar". Address, week and when the roster was updated stay on #/farmacias. */
  return '<div class="duty-banner duty-banner-compact"><a class="duty-banner-link" href="#/farmacias">' +
    '<span class="duty-banner-label">' + (callAction.code === "SUCCESS_DEMO_CALL" ? "Plantão de demonstração (fictício)" : "Farmácia de plantão hoje") + "</span>" +
    '<span class="duty-banner-name">' + escapeHtmlText(dutyPharmacy.businessName) + "</span></a>" +
    callButtonHtml + "</div>";
}

function buildCategoryGridHtml() {
  var categoryTiles = DEMO_CATEGORIES.map(function (category) {
    return '<a class="category-tile tile-' + category.categorySlug + '" href="#/categoria/' + category.categorySlug + '">' +
      '<span class="category-tile-emoji" aria-hidden="true">' + category.categoryEmoji + "</span><span>" + escapeHtmlText(category.categoryName) + "</span></a>";
  }).join("");
  return '<div class="category-grid">' + categoryTiles + "</div>";
}

/* "Abertos agora" (12/12): one plain list of the shops open now, in place of the clothesline, "Pra agora" and the
   city highlights list, which showed the same shops three times. Closed shops are one tap away in the categories. */
function buildOpenNowListHtml() {
  var openBusinesses = getAllDemoBusinesses().filter(function (business) { return getBusinessOpenStatusNow(business).isOpenNow; });
  if (openBusinesses.length === 0) {
    return '<h2 class="section-heading">Abertos agora</h2><div class="empty-state">Nenhum comércio aberto neste horário. Os cardápios dá para ver nas categorias acima.</div>';
  }
  return '<h2 class="section-heading">Abertos agora</h2>' + buildStorefrontStreetHtml(openBusinesses);
}

/* Simpler home (Rafael 12/12, "simples e direto"): search, plantão in one line, categories, the shops open now,
   what was left over today, and one way in for shop owners. */
/* Shop tools stay out of the resident's home: they show up only after signing in (Rafael 14/12, "esconder atalhos"). */
var HOME_MERCHANT_BUTTON_HTML = '<a class="ghost-button home-merchant-button" href="#/seu-comercio">Tem um comércio? Coloque sua loja aqui</a>';

function buildHomeMerchantEntryHtml() {
  if (typeof areDemoToolsAllowed === "function" && !areDemoToolsAllowed()) {
    return '<div class="home-merchant-entry">' + HOME_MERCHANT_BUTTON_HTML + '</div>';
  }
  var session = loadActiveLoginSession();
  if (!session) {
    return '<div class="home-merchant-entry">' + HOME_MERCHANT_BUTTON_HTML +
      '<p class="home-session-links">Já tem loja? <a href="#/entrar">Entrar</a></p></div>';
  }
  var toolLinks = session.roleKey === "manager"
    ? '<a href="#/gestor">Painel do gestor</a> · <a href="#/cadastrar-loja">Cadastrar loja com o comerciante</a>'
    : '<a href="#/dono">Painel do dono</a> · <a href="#/editar-loja">Meu cardápio</a> · <a href="#/planos">Planos</a> · <a href="#/divulgar">Folheto com QR</a> · <a href="#/o-que-voce-paga">O que a loja paga</a>';
  return '<div class="home-merchant-entry"><p class="home-session-links home-session-line">Entrou como ' + (session.roleKey === "manager" ? "gestor" : escapeHtmlText(session.businessName)) +
    '. <button type="button" class="home-sign-out-button" id="home-sign-out">Sair</button></p><p class="home-session-links">' + toolLinks + '</p></div>';
}

function renderHomeScreen(screenRootElement) {
  screenRootElement.innerHTML =
    '<header class="home-awning">' +
    buildCitySelectorButtonHtml() +
    '<h1 class="home-city-name">Vitrine de ' + escapeHtmlText(DEMO_CITY.cityName) + "</h1>" +
    '<div class="home-awning-subtitle">O comércio da cidade inteira na sua mão</div>' +
    '<a class="home-search-link" href="#/buscar"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>Buscar produto ou loja</a></header>' +
    '<div class="home-content">' +
    buildDutyBannerHtml() +
    '<h2 class="section-heading">O que você procura?</h2>' + buildCategoryGridHtml() +
    buildOpenNowListHtml() + buildCityLeftoversHtml() +
    buildSuggestStoreLinkHtml("Não encontrou? Sugira um estabelecimento") +
    '<p class="home-session-links home-resident-links"><a href="#/minhas-lojas">Minhas lojas</a><a href="#/meus-pedidos">Meus pedidos</a>' + (typeof areDemoToolsAllowed === "function" && !areDemoToolsAllowed() ? "" : '<a href="#/cartoes">Cartões na wallet</a>') + '<a href="#/privacidade">Privacidade e meus dados</a><a href="#/ajuda">Como funciona</a></p>' +
    buildHomeMerchantEntryHtml() +
    localProfileLinks() +
    '<div class="demo-footer-note">Demonstração com comércios, preços e telefones fictícios, menos os da RD Engenharia, que é real.</div></div>';
  var signOutButton = document.getElementById("home-sign-out");
  if (signOutButton) { signOutButton.addEventListener("click", function () { signOutOfDemo(); renderHomeScreen(screenRootElement); }); }
  wireCitySelector(screenRootElement);
}

function localProfileLinks() {
  if (typeof canShowLocalProfile !== "function" || !canShowLocalProfile()) return "";
  try {
    var profile = JSON.parse(localStorage.getItem("vitrine-profile-demo-1"));
    if (profile && profile.live) {
      return '<p class="home-session-links"><a id="local-public" href="cadastro.html?visitante">Ver perfil aprovado • simulação local</a></p>';
    }
  } catch (ignored) { return ""; }
  return "";
}
