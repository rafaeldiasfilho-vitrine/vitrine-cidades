"use strict";
/* Piloto P1 (Rafael, 22/12: "P1 no piloto; P2 depois"): descoberta, catálogo e contato. Sem pedido, compra, pagamento,
   reserva ou estoque prometido. PILOT_MODE é uma constante do código: NÃO ler URL, hash, cookie nem localStorage para
   mudar o valor. A implementação anterior fica preservada atrás dela. Puro, carregado antes de tudo. */

var PILOT_MODE = true;

var PILOT_BLOCKED_ROUTE_NAMES = ["carrinho", "cart", "enviar", "pedido-gerado", "pedido", "meus-pedidos", "mesa", "garcom", "cartoes"];

function isPilotBlockedRoute(routeName) { return PILOT_BLOCKED_ROUTE_NAMES.indexOf(routeName) !== -1; }

/* Neutral screen for a blocked address. `business` is the shop in the address, or null. */
function describePilotUnavailable(business) {
  var hasStore = Boolean(business && business.businessSlug);
  return {
    screenTitle: "Não disponível nesta versão",
    messageText: "Aqui você vê as lojas, o catálogo e o contato. Este app não faz pedidos.",
    actionLabel: hasStore ? "Ver a loja" : "Voltar ao início",
    actionHref: hasStore ? "#/loja/" + business.businessSlug : "#/"
  };
}

/* Shows the informed hours only: never "aberto agora". A closing notice and the duty roster stay (both are informed). */
function presentPilotOpenStatus(openStatus) {
  var operating = openStatus && openStatus.operating;
  if (!operating || operating.stateKind === "closed_exceptional" || operating.stateKind === "on_duty") { return openStatus; }
  return Object.assign({}, openStatus, {
    operating: { stateKind: "usual_unconfirmed", chipText: "Horário informado", noticeText: "Horário informado pela loja; pode mudar. Confirme antes de ir." }
  });
}

/* Only a shop that authorized its own number has a destination; demo numbers are fictitious. Never makes one up. */
function resolvePilotShopWhatsappLink(business) {
  var number = business && business.realWhatsappAuthorized === true ? String(business.whatsappNumber || "") : "";
  return /^55\d{10,11}$/.test(number) ? "https://wa.me/" + number : "";
}

/* "Where does this link go?" for links that leave the app; "" for links that stay. */
function describePilotExit(hrefText, pageOrigin) {
  var href = String(hrefText || "");
  if (/^tel:/i.test(href)) { return "o telefone"; }
  if (!/^https?:\/\//i.test(href) || (pageOrigin && href.indexOf(pageOrigin + "/") === 0)) { return ""; }
  var host = href.replace(/^https?:\/\//i, "").split(/[/?#]/)[0].toLowerCase();
  if (host === "wa.me" || host === "api.whatsapp.com") { return "o WhatsApp"; }
  if (/(^|\.)google\.com$/.test(host) && href.indexOf("/maps") !== -1) { return "o Google Maps"; }
  return "o site " + host;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    PILOT_MODE: PILOT_MODE, PILOT_BLOCKED_ROUTE_NAMES: PILOT_BLOCKED_ROUTE_NAMES, isPilotBlockedRoute: isPilotBlockedRoute,
    describePilotUnavailable: describePilotUnavailable, presentPilotOpenStatus: presentPilotOpenStatus,
    resolvePilotShopWhatsappLink: resolvePilotShopWhatsappLink, describePilotExit: describePilotExit
  };
}
