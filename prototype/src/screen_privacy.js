"use strict";
/* #/privacidade: terms and privacy in plain words (demonstration text) plus "Meus dados neste aparelho" with erase buttons. */

var PRIVACY_ERASE_PENDING_GROUP = "";

/* O endereço vem de data/release_contact_config.js, preenchido só na versão montada para publicar. */
function buildPrivacyContactHtml() {
  var email = typeof VITRINE_CONTACT !== "undefined" ? String(VITRINE_CONTACT.privacyEmail || "") : "";
  if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
    return '<p class="manager-meta">O canal para pedidos sobre seus dados ainda não está configurado nesta versão.</p>';
  }
  return '<p class="manager-meta">Canal temporário para pedidos sobre seus dados: <a href="mailto:' + escapeHtmlText(email) + '">' + escapeHtmlText(email) + "</a>. Depois será trocado por um e-mail do aplicativo.</p>";
}

function buildPrivacyTextHtml() {
  var profile = typeof readAppProfile === "function" ? readAppProfile() : "buyer";
  var isServer = typeof isServerMode === "function" && isServerMode();
  return '<section class="privacy-text" aria-labelledby="privacy-terms-title"><h2 class="section-heading" id="privacy-terms-title">Termos e privacidade</h2><div class="owner-card">' +
    "<p><strong>Esta é uma demonstração.</strong> Os comércios, preços e telefones são inventados, menos os da RD Engenharia, que é real.</p>" +
    (isServer
      ? "<p><strong>Teste com servidor ligado neste aparelho:</strong> o pedido pelo app, com nome, endereço e itens, é gravado num banco de teste (Supabase, São Paulo) e a loja de teste lê. Use só dados inventados.</p>" +
        "<p>O meio de pagamento escolhido é só uma preferência informada à loja: o app não cobra nem confirma pagamento. Apagar os dados deste aparelho não apaga o que já está no banco, e o prazo para apagar ainda não foi definido.</p>"
      : "<p>O app ainda não tem servidor próprio: o que você preenche fica neste aparelho.</p>" +
        "<p>O pedido pede seu nome e, na entrega, o endereço. Nesta demonstração eles ficam neste aparelho e, se você mandar o pedido pelo WhatsApp, vão no texto da mensagem.</p>") +
    "<p>O site é hospedado no GitHub Pages, que recebe o endereço de internet (IP) de quem o abre. Ao tocar em um botão que abre o WhatsApp, o Google Maps ou outro site, o que vai junto passa a seguir as regras desse serviço.</p>" +
    "<p>Quando existir a versão de verdade, ela só vai pedir os dados necessários para o pedido e vai dizer para quem eles vão, quanto tempo ficam e como apagar.</p>" +
    "<ul><li>A Vitrine não cobra comissão e não recebe pagamento: você paga direto à loja.</li><li>Quem entrega e quem prepara é a loja.</li>" +
    "<li>Farmácia aparece só como diretório, sem receita nem venda de remédio pelo app.</li>" +
    (profile === "presentation" ? "<li>O gestor da cidade só vê números agrupados e o que moradores enviaram sem nome.</li>" : "") + "</ul>" +
    '<p class="manager-meta">Responsável pela Vitrine Cidades e pelos dados: Rafael.</p>' +
    buildPrivacyContactHtml() +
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

var PRIVACY_ERASE_FAILED_TEXT = "Não deu para confirmar que tudo foi apagado neste aparelho. Tente de novo.";

/* A sacola não está no localStorage: a chave dela é respondida pelo registro no IndexedDB. */
function deviceStorageWithCart() {
  var disk = window.localStorage;
  if (typeof usesCartDatabase !== "function" || !usesCartDatabase()) { return disk; }
  var listKeys = function () {
    var keys = [];
    for (var index = 0; index < disk.length; index += 1) { keys.push(disk.key(index)); }
    if (keys.indexOf(CART_STORAGE_KEY) === -1) { keys.push(CART_STORAGE_KEY); }
    return keys;
  };
  return {
    getItem: function (key) {
      if (key !== CART_STORAGE_KEY) { return disk.getItem(key); }
      var text = readCartText();
      return text === undefined ? "?" : text; /* sem leitura, não se diz que está vazia */
    },
    removeItem: function (key) { if (key === CART_STORAGE_KEY) { writeCartText(null); } else { disk.removeItem(key); } },
    get length() { return listKeys().length; },
    key: function (index) { return listKeys()[index]; }
  };
}

function renderPrivacyScreen(screenRootElement) {
  var summary = summarizeDeviceData(deviceStorageWithCart(), window.sessionStorage);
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
      withCartLock(function () {
        var disk = deviceStorageWithCart();
        var erased = eraseDeviceData(disk, window.sessionStorage, groupKey);
        var isComplete = erased.code === "SUCCESS_DATA_ERASED";
        /* the bag also lives in memory: it is forgotten only once the storage really dropped it */
        var bagStillStored = true;
        try { bagStillStored = disk.getItem(CART_STORAGE_KEY) !== null; } catch (storageError) { /* sem leitura, não dá para dizer que sumiu */ }
        if ((groupKey === "bag" || groupKey === "all") && !bagStillStored) { forgetCurrentCartState(); }
        /* "Apagar tudo" também encerra a entrada da loja nas outras abas. */
        if ((groupKey === "serverTest" || groupKey === "all") && typeof signOutStore === "function") { signOutStore(); }
        var cleared = isComplete && (groupKey === "serverTest" || groupKey === "all") && typeof resetSendGate === "function";
        return { isComplete: isComplete, clearGate: cleared };
      }).then(function (result) {
        /* Só depois de a vez estar gravada se diz "apagado". */
        var gate = result.clearGate ? resetSendGate().then(function () { return true; }, function () { return false; }) : Promise.resolve(true);
        return gate.then(function (isGateCleared) {
          PRIVACY_ERASE_PENDING_GROUP = "";
          updateCartBadgeCount();
          renderPrivacyScreen(screenRootElement);
          showToastMessage(result.isComplete && isGateCleared ? "Dados apagados deste aparelho." : PRIVACY_ERASE_FAILED_TEXT);
        });
      }).catch(function () { PRIVACY_ERASE_PENDING_GROUP = ""; renderPrivacyScreen(screenRootElement); showToastMessage(PRIVACY_ERASE_FAILED_TEXT); });
    });
  });
}
