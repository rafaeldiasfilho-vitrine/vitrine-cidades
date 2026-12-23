"use strict";
/* #/privacidade: terms and privacy in plain words (demonstration text) plus "Meus dados neste aparelho" with erase buttons. */

var PRIVACY_ERASE_PENDING_GROUP = "";

function buildPrivacyTextHtml() {
  return '<section class="privacy-text" aria-labelledby="privacy-terms-title"><h2 class="section-heading" id="privacy-terms-title">Termos e privacidade</h2><div class="owner-card">' +
    "<p><strong>Esta é uma demonstração.</strong> Os comércios, preços e telefones são inventados, menos os da RD Engenharia, que é real.</p>" +
    "<p>O app ainda não tem servidor próprio: o que você preenche fica neste aparelho. O site é hospedado no GitHub Pages, que recebe o endereço de internet (IP) de quem o abre. Ao tocar em um botão que abre o WhatsApp, o Google Maps ou outro site, o que vai junto passa a seguir as regras desse serviço.</p>" +
    (PILOT_MODE ? "<p>Esta versão não faz pedidos e não pede nome nem endereço.</p>" : "<p>Quando existir a versão de verdade, ela só vai pedir os dados necessários para o pedido (nome e endereço de entrega) e vai dizer para quem eles vão, quanto tempo ficam e como apagar.</p>") +
    (PILOT_MODE ? "<ul><li>A Vitrine não vende e não recebe pagamento.</li>" : "<ul><li>A Vitrine não cobra comissão e não recebe pagamento: você paga direto à loja.</li><li>Quem entrega e quem prepara é a loja.</li>") +
    "<li>Farmácia aparece só como diretório, sem receita nem venda de remédio pelo app.</li><li>O gestor da cidade só vê números agrupados e o que moradores enviaram sem nome.</li></ul>" +
    '<p class="manager-meta">Responsável pelos dados: Rafael. Canal para pedidos sobre eles: ainda a definir antes de o app abrir ao público.</p>' + /* PENDENTE Rafael: canal (LGPD). Não publicar e-mail, telefone nem sobrenome. */
    '<p class="manager-meta">O texto definitivo dos termos e da política de privacidade será escrito e revisado por profissional antes de o app abrir ao público.</p></div></section>';
}

function buildPrivacyDataHtml(summary) {
  var rows = summary.groups.map(function (group) {
    var isPending = PRIVACY_ERASE_PENDING_GROUP === group.groupKey;
    var actionHtml = !group.hasData ? '<span class="manager-meta privacy-empty-mark">Nada guardado</span>'
      : isPending ? '<button type="button" class="primary-button privacy-erase" data-erase-confirm="' + group.groupKey + '" aria-label="Confirmar: apagar ' + escapeHtmlText(group.label) + '">Sim, apagar</button><button type="button" class="ghost-button privacy-erase" data-erase-cancel>Não apagar</button>'
      : '<button type="button" class="ghost-button privacy-erase" data-erase-group="' + group.groupKey + '" aria-label="Apagar: ' + escapeHtmlText(group.label) + '">Apagar</button>';
    return '<li class="privacy-row"><div><strong>' + escapeHtmlText(group.label) + '</strong><p class="manager-meta">' + escapeHtmlText(group.detail) + '</p></div><div class="privacy-actions">' + actionHtml + "</div></li>";
  }).join("");
  var allHtml = !summary.hasAnyData ? '<p class="manager-meta">Este aparelho não guarda nenhum dado seu.</p>'
    : PRIVACY_ERASE_PENDING_GROUP === "all" ? '<button type="button" class="primary-button privacy-erase-all" data-erase-confirm="all">Confirmar: apagar tudo</button><button type="button" class="ghost-button privacy-erase-all" data-erase-cancel>Não apagar</button>'
    : '<button type="button" class="ghost-button privacy-erase-all" data-erase-group="all">Apagar tudo deste aparelho</button>';
  return '<section aria-labelledby="privacy-data-title"><h2 class="section-heading" id="privacy-data-title">Meus dados neste aparelho</h2><div class="owner-card"><ul class="privacy-list">' + rows + "</ul>" + allHtml + "</div></section>";
}

function renderPrivacyScreen(screenRootElement) {
  var summary = summarizeDeviceData(window.localStorage, window.sessionStorage);
  screenRootElement.innerHTML = '<div class="screen-header"><a class="back-button" href="#/" aria-label="Voltar">←</a><h1 class="screen-title">Privacidade e meus dados</h1></div>' +
    buildPrivacyDataHtml(summary) + buildPrivacyTextHtml() + '<div class="demo-footer-note">Apagar não desfaz. A sacola e a lista de lojas voltam vazias.</div>';
  screenRootElement.querySelectorAll("[data-erase-group]").forEach(function (eraseButton) {
    eraseButton.addEventListener("click", function () { PRIVACY_ERASE_PENDING_GROUP = eraseButton.getAttribute("data-erase-group"); renderPrivacyScreen(screenRootElement); });
  });
  screenRootElement.querySelectorAll("[data-erase-cancel]").forEach(function (cancelButton) {
    cancelButton.addEventListener("click", function () { PRIVACY_ERASE_PENDING_GROUP = ""; renderPrivacyScreen(screenRootElement); });
  });
  screenRootElement.querySelectorAll("[data-erase-confirm]").forEach(function (confirmButton) {
    confirmButton.addEventListener("click", function () {
      var groupKey = confirmButton.getAttribute("data-erase-confirm");
      if (groupKey === "bag" || groupKey === "all") { clearCurrentCartState(); } /* the bag also lives in memory */
      eraseDeviceData(window.localStorage, window.sessionStorage, groupKey);
      PRIVACY_ERASE_PENDING_GROUP = "";
      updateCartBadgeCount();
      renderPrivacyScreen(screenRootElement);
      showToastMessage("Dados apagados deste aparelho.");
    });
  });
}
