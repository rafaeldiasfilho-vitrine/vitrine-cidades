"use strict";
/* Demos (cartões na wallet, pedido na mesa e tela do garçom) só existem num endereço de apresentação aprovado.
   Decisão do Rafael (2026-12-19): piloto e apresentação ficam em ambientes separados; nada de chave no navegador.
   Regra: a demo liga só se a origem (https + endereço + porta) for IGUAL a uma da lista abaixo. A lista nasce VAZIA:
   enquanto ninguém aprovar um endereço, as demos ficam desligadas em todo lugar (piloto, prévias, cópias locais).
   Isto separa as experiências; não controla o acesso ao conteúdo da apresentação.
   NÃO ler localStorage, URL, cookie nem hash para ligar: #/apresentacao não existe. */

var DEMO_APPROVED_ORIGINS = [];
var DEMO_ROUTE_NAMES = ["cartoes", "mesa", "garcom"];

function isDemoEnvironment(originText, approvedOrigins) {
  if (typeof originText !== "string" || !/^https:\/\/[^/?#\s]+$/.test(originText)) { return false; }
  if (!Array.isArray(approvedOrigins)) { return false; }
  return approvedOrigins.some(function (approvedOrigin) { return approvedOrigin === originText; });
}

function isDemoEnvironmentHere() {
  return typeof window !== "undefined" && Boolean(window.location) && isDemoEnvironment(window.location.origin, DEMO_APPROVED_ORIGINS);
}

function isDemoRouteName(routeName) { return DEMO_ROUTE_NAMES.indexOf(routeName) !== -1; }

/* O QR da mesa mostrado na apresentação aponta para a própria apresentação, nunca para o site público do piloto. */
function buildDemoPageBaseUrl(hrefText) {
  var baseText = String(hrefText || "").replace(/[#?].*$/, "").replace(/index\.html$/, "");
  return /^https:\/\/[^/?#\s]+\//.test(baseText) ? baseText : "";
}

/* Texto da tela "indisponível" (rotas de demo fora da apresentação). `business` é a loja do QR, ou null se não existir. */
function describeDemoUnavailable(routeName, business) {
  if (routeName === "mesa") {
    var hasStore = Boolean(business && business.businessSlug);
    return {
      screenTitle: "Pedido na mesa", messageHtml: "Este QR ainda não faz pedidos.<br>Chame o garçom ou peça no balcão.",
      actionLabel: hasStore ? "Ver o cardápio da loja" : "Ver comércios", actionHref: hasStore ? "#/loja/" + business.businessSlug : "#/"
    };
  }
  return {
    screenTitle: routeName === "garcom" ? "Tela do garçom" : "Cartões na wallet",
    messageHtml: "Esta tela de demonstração não está disponível neste endereço.", actionLabel: "Ver comércios", actionHref: "#/"
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    DEMO_APPROVED_ORIGINS: DEMO_APPROVED_ORIGINS, DEMO_ROUTE_NAMES: DEMO_ROUTE_NAMES, isDemoEnvironment: isDemoEnvironment,
    isDemoRouteName: isDemoRouteName, buildDemoPageBaseUrl: buildDemoPageBaseUrl, describeDemoUnavailable: describeDemoUnavailable
  };
}
