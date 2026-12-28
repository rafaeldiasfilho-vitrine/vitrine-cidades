"use strict";
/* Quem está usando o app e o que cada um pode abrir. Três perfis:
   "buyer" (padrão): quem compra; nada de loja, gestor ou demonstração.
   "presentation": a demonstração completa, só nos hosts listados em data/environment_config.js (vazio = nenhum).
   "server" (modo real): vence a apresentação; nada simulado, e o lojista vê só a caixa de pedidos do banco.
   Endereço (query, #) e armazenamento do aparelho nunca ligam a apresentação.
   Isto é separação de telas, não segurança: quem protege dado é o banco (RLS). */

/* Rotas abertas a qualquer perfil. */
var BUYER_ROUTE_NAMES = ["", "categoria", "loja", "buscar", "farmacias", "carrinho", "enviar", "pedido-gerado", "pedido",
  "meus-pedidos", "minhas-lojas", "ajuda", "privacidade", "o-que-voce-paga", "seu-comercio"];
var STORE_OWNER_ROUTE_NAMES = ["painel", "dono", "administrador", "admin"];
var TABLE_ROUTE_NAMES = ["mesa", "garcom"];
var PRESENTATION_ROUTE_NAMES = ["aparencia", "divulgar", "editar-loja", "cadastrar-loja", "meu-cadastro", "entrar", "planos",
  "gestor", "cartoes", "sugerir"];

/* Comparação exata com a lista do ambiente. Sem lista, sem host ou configuração estranha: fechado. */
function isPresentationEnvironment(pageLocation, environment) {
  if (!pageLocation || !environment || !Array.isArray(environment.presentationHosts)) { return false; }
  var host = pageLocation.protocol === "file:" ? "file:" : String(pageLocation.hostname || "").toLowerCase();
  return host !== "" && environment.presentationHosts.indexOf(host) !== -1;
}

function resolveAppProfile(isPresentation, isServer) {
  if (isServer) { return "server"; }
  return isPresentation ? "presentation" : "buyer";
}

/* "open" | "server-inbox" | "table" | "unavailable". Rota desconhecida cai na Início, como no roteador. */
function resolveRouteAccess(profile, routeName) {
  var name = String(routeName || "");
  var isKnown = BUYER_ROUTE_NAMES.concat(STORE_OWNER_ROUTE_NAMES, TABLE_ROUTE_NAMES, PRESENTATION_ROUTE_NAMES).indexOf(name) !== -1;
  if (!isKnown || BUYER_ROUTE_NAMES.indexOf(name) !== -1 || profile === "presentation") { return "open"; }
  if (TABLE_ROUTE_NAMES.indexOf(name) !== -1) { return "table"; }
  if (profile === "server" && STORE_OWNER_ROUTE_NAMES.indexOf(name) !== -1) { return "server-inbox"; }
  return "unavailable";
}

function readAppProfile() {
  var isPresentation = typeof window !== "undefined" && typeof VITRINE_ENVIRONMENT !== "undefined" &&
    isPresentationEnvironment(window.location, VITRINE_ENVIRONMENT);
  return resolveAppProfile(isPresentation, typeof isServerMode === "function" && isServerMode());
}

/* Para as telas: ferramentas simuladas (gestor, plano, avisos, assumir perfil) só na apresentação. */
function areDemoToolsAllowed() { return readAppProfile() === "presentation"; }

if (typeof module !== "undefined" && module.exports) {
  module.exports = { isPresentationEnvironment: isPresentationEnvironment, resolveAppProfile: resolveAppProfile, resolveRouteAccess: resolveRouteAccess,
    BUYER_ROUTE_NAMES: BUYER_ROUTE_NAMES, STORE_OWNER_ROUTE_NAMES: STORE_OWNER_ROUTE_NAMES, TABLE_ROUTE_NAMES: TABLE_ROUTE_NAMES,
    PRESENTATION_ROUTE_NAMES: PRESENTATION_ROUTE_NAMES };
}
