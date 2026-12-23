"use strict";
/* Piloto P1: the neutral screen, the shop's contact block and the warning before leaving the app. */

function renderPilotUnavailableScreen(screenRootElement, routeName, routeParam) {
  var storeRoute = routeName === "mesa" || routeName === "pedido-gerado" || routeName === "garcom";
  var view = describePilotUnavailable(storeRoute ? findDemoBusinessBySlug(routeParam) : null);
  screenRootElement.innerHTML = '<div class="empty-state"><h1 class="screen-title">' + escapeHtmlText(view.screenTitle) + "</h1><p>" +
    escapeHtmlText(view.messageText) + "</p></div>" +
    '<a class="primary-button empty-state-action" href="' + escapeHtmlText(view.actionHref) + '">' + escapeHtmlText(view.actionLabel) + "</a>";
}

function buildPilotContactHtml(business) {
  var link = resolvePilotShopWhatsappLink(business);
  var body = link
    ? '<a class="primary-button pilot-contact-button" href="' + escapeHtmlText(link) + '" target="_blank" rel="noopener">Chamar no WhatsApp</a>' +
      '<p class="muted-text"><strong>Contato real:</strong> este é o WhatsApp de ' + escapeHtmlText(business.businessName) + ", uma empresa de verdade. Abre fora do Vitrine; nada é enviado sozinho.</p>"
    : '<p class="muted-text">Demonstração: os telefones desta loja são fictícios, então não há contato nesta versão.</p>';
  return '<section class="pilot-contact" aria-label="Contato"><h2 class="section-heading">Contato</h2>' + body + "</section>";
}

/* One choke point for every link that leaves the app: ask first, then the person taps the real link. */
function openPilotExitDialog(linkHref, destinationText, opener) {
  var overlayElement = document.createElement("div");
  overlayElement.className = "sheet-overlay";
  overlayElement.innerHTML = '<div class="product-sheet pilot-exit" role="dialog" aria-modal="true" aria-labelledby="pilot-exit-title" aria-describedby="pilot-exit-text">' +
    '<h2 class="sheet-title" id="pilot-exit-title" tabindex="-1">Sair do Vitrine?</h2>' +
    '<p id="pilot-exit-text">Você vai abrir ' + escapeHtmlText(destinationText) + ". Nada é enviado sozinho.</p>" +
    '<a class="primary-button" id="pilot-exit-continue" href="' + escapeHtmlText(linkHref) + '"' + (/^tel:/i.test(linkHref) ? "" : ' target="_blank" rel="noopener"') + ">Continuar</a>" +
    '<button type="button" class="ghost-button" id="pilot-exit-cancel">Ficar aqui</button></div>';
  document.body.appendChild(overlayElement);
  document.body.classList.add("sheet-open");
  function close() {
    document.removeEventListener("keydown", onKeydown);
    window.removeEventListener("hashchange", close);
    overlayElement.remove();
    if (!document.querySelector(".sheet-overlay")) { document.body.classList.remove("sheet-open"); }
    if (opener && opener.focus && document.body.contains(opener)) { opener.focus(); }
  }
  function onKeydown(keyEvent) {
    if (keyEvent.key === "Escape") { keyEvent.stopImmediatePropagation(); close(); return; }
    if (keyEvent.key !== "Tab") { return; }
    var focusable = Array.prototype.slice.call(overlayElement.querySelectorAll("a, button"));
    var targetIndex = pickFocusTrapTargetIndex(focusable.length, focusable.indexOf(document.activeElement), keyEvent.shiftKey);
    if (targetIndex < 0) { return; }
    keyEvent.preventDefault();
    focusable[targetIndex].focus();
  }
  document.addEventListener("keydown", onKeydown, true);
  window.addEventListener("hashchange", close);
  overlayElement.addEventListener("click", function (clickEvent) { if (clickEvent.target === overlayElement) { close(); } });
  overlayElement.querySelector("#pilot-exit-cancel").addEventListener("click", close);
  overlayElement.querySelector("#pilot-exit-continue").addEventListener("click", function () { window.setTimeout(close, 0); });
  overlayElement.querySelector("#pilot-exit-title").focus();
}

/* The share menu refused (not the person closing it): offer the same link, behind the same warning. */
function handlePilotShareFailure(shareError, linkElement) {
  if (!PILOT_MODE || (shareError && shareError.name === "AbortError")) { return; }
  openPilotExitDialog(linkElement.href, describePilotExit(linkElement.href, window.location.origin), linkElement);
}

if (PILOT_MODE) {
  document.addEventListener("click", function (clickEvent) {
    var linkElement = clickEvent.target.closest ? clickEvent.target.closest("a[href]") : null;
    if (!linkElement || linkElement.id === "pilot-exit-continue") { return; }
    var destinationText = describePilotExit(linkElement.href, window.location.origin);
    if (!destinationText) { return; }
    clickEvent.preventDefault(); /* never follows the link by itself, even if the share handler below is missing */
    /* Share links keep the phone's share menu (screen_business_page.js); the WhatsApp fallback still asks first. */
    if (typeof navigator.share === "function" && linkElement.matches(".store-share-button, [data-share-link-url]")) { return; }
    clickEvent.stopPropagation();
    openPilotExitDialog(linkElement.href, destinationText, linkElement);
  }, true);
}
