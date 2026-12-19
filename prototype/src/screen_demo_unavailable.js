"use strict";
/* Rotas de demonstração (#/cartoes, #/mesa/..., #/garcom/...) fora do endereço de apresentação aprovado. Sem pedido,
   chamado ou conta. Para a mesa: o QR antigo leva à fachada normal da loja, se ela existir, senão à lista de comércios. */

function renderDemoUnavailableScreen(screenRootElement, routeName, businessSlug) {
  var business = routeName === "mesa" ? findDemoBusinessBySlug(businessSlug) : null;
  var copy = describeDemoUnavailable(routeName, business);
  screenRootElement.innerHTML = '<div class="screen-header"><a class="back-button" href="#/" aria-label="Voltar">←</a><h1 class="screen-title">' + escapeHtmlText(copy.screenTitle) + "</h1></div>" +
    '<div class="empty-state"><div class="empty-state-emoji" aria-hidden="true">🍽️</div>' + copy.messageHtml + "</div>" +
    '<a class="primary-button empty-state-action" href="' + escapeHtmlText(copy.actionHref) + '">' + escapeHtmlText(copy.actionLabel) + "</a>";
}
