"use strict";
/* #/cartoes: demonstração dos cinco cartões de wallet (Apple e Google). Nada é emitido; o QR é de exemplo. */

var walletSelectedStyle = "apple";

function buildWalletQrHtml(card) {
  if (!card.qrText) { return ""; }
  return '<div class="wallet-qr">' + buildQrCodeSvg(encodeQrCodeMatrix(card.qrText), "QR de exemplo do cartão " + card.cardTitle) +
    (card.qrCaption ? '<span class="wallet-qr-caption">' + escapeHtmlText(card.qrCaption) + "</span>" : "") + "</div>";
}

function buildWalletStampsHtml(card) {
  if (!card.stamps) { return ""; }
  return '<ol class="wallet-stamps" aria-label="' + escapeHtmlText(card.headerValue + " carimbos") + '">' + card.stamps.map(function (stamp) {
    return '<li class="wallet-stamp wallet-stamp-' + stamp.state + '">' + (stamp.state === "done" ? "✓" : (stamp.state === "prize" ? "★" : "")) + "</li>";
  }).join("") + "</ol>";
}

function buildWalletStepsHtml(card) {
  if (!card.steps) { return ""; }
  return '<div class="wallet-progress" role="img" aria-label="Pedido ' + card.progressPercent + '% do caminho"><i style="width:' + card.progressPercent + '%"></i></div>' +
    '<ol class="wallet-steps">' + card.steps.map(function (step) { return '<li class="wallet-step wallet-step-' + step.state + '"><b></b>' + escapeHtmlText(step.label) + "</li>"; }).join("") + "</ol>";
}

function buildWalletPerksHtml(card) {
  if (!card.perks) { return ""; }
  return '<ul class="wallet-perks">' + card.perks.map(function (perk) {
    return "<li><span>" + escapeHtmlText(perk.label) + "</span><strong>" + escapeHtmlText(perk.value) + "</strong></li>";
  }).join("") + "</ul>";
}

function buildWalletFieldsHtml(card) {
  if (!card.fieldPairs.length) { return ""; }
  return '<dl class="wallet-fields">' + card.fieldPairs.map(function (pair) {
    return "<div><dt>" + escapeHtmlText(pair.label) + "</dt><dd>" + escapeHtmlText(pair.value) + "</dd></div>";
  }).join("") + "</dl>";
}

function buildWalletCardHtml(card, styleName) {
  var isApple = styleName === "apple";
  var headHtml = '<div class="wallet-card-head"><span class="wallet-logo"><i aria-hidden="true">' + escapeHtmlText(card.storeName.charAt(0)) + "</i>" + escapeHtmlText(card.storeName) + "</span>" +
    '<span class="wallet-head-value"><small>' + escapeHtmlText(card.headerLabel) + "</small>" + escapeHtmlText(card.headerValue) + "</span></div>";
  return '<article class="wallet-card wallet-card-' + styleName + " " + card.colorClass + '" aria-label="' + escapeHtmlText(card.cardTitle + " (" + (isApple ? "Apple Wallet" : "Google Wallet") + ")") + '">' +
    headHtml + '<p class="wallet-kicker">' + escapeHtmlText(card.kicker) + '</p><h3 class="wallet-heading">' + escapeHtmlText(card.heading) + "</h3>" +
    buildWalletStampsHtml(card) + buildWalletStepsHtml(card) + buildWalletPerksHtml(card) + buildWalletFieldsHtml(card) + buildWalletQrHtml(card) + "</article>";
}

function buildWalletNoticeHtml(card) {
  if (!card.notice) { return ""; }
  return '<div class="wallet-notice"><span class="wallet-notice-icon" aria-hidden="true">V</span><div><strong>' + escapeHtmlText(card.notice.title) + "</strong><span>" +
    escapeHtmlText(card.notice.body) + "</span><small>" + escapeHtmlText(card.notice.when) + "</small></div></div>";
}

function buildWalletSectionHtml(card, styleName) {
  return '<section class="wallet-section" aria-labelledby="wallet-' + card.cardId + '-title"><h2 class="section-heading" id="wallet-' + card.cardId + '-title">' +
    card.cardNumber + ". " + escapeHtmlText(card.cardTitle) + '</h2><p class="wallet-purpose">' + escapeHtmlText(card.cardPurpose) + "</p>" +
    '<div class="wallet-stage">' + buildWalletCardHtml(card, styleName) + buildWalletNoticeHtml(card) + "</div></section>";
}

function renderWalletCardsScreen(screenRootElement) {
  var styleName = normalizeWalletStyle(walletSelectedStyle);
  var cardList = buildWalletCards(new Date());
  screenRootElement.innerHTML = '<div class="screen-header"><a class="back-button" href="#/" aria-label="Voltar">←</a><h1 class="screen-title">Cartões na wallet</h1></div>' +
    '<p class="wallet-lead">Como os cartões do Vitrine apareceriam na carteira do celular do cliente. É só uma demonstração: nada é adicionado de verdade.</p>' +
    '<div class="wallet-style-switch" role="group" aria-label="Estilo da carteira">' + WALLET_STYLE_NAMES.map(function (name) {
      return '<button type="button" class="wallet-style-button" data-wallet-style="' + name + '" aria-pressed="' + (name === styleName) + '">' + (name === "apple" ? "Apple Wallet" : "Google Wallet") + "</button>";
    }).join("") + "</div>" +
    '<div class="wallet-grid">' + cardList.map(function (card) { return buildWalletSectionHtml(card, styleName); }).join("") + "</div>" +
    '<div class="demo-footer-note">Demonstração: lojas, códigos e QRs inventados. Na versão real, cada cartão precisa de servidor para emitir e atualizar, conta de desenvolvedor Apple (paga) e a API do Google Wallet.</div>';
  Array.prototype.forEach.call(screenRootElement.querySelectorAll("[data-wallet-style]"), function (buttonElement) {
    buttonElement.addEventListener("click", function () {
      walletSelectedStyle = normalizeWalletStyle(buttonElement.getAttribute("data-wallet-style"));
      renderWalletCardsScreen(screenRootElement);
      var focusButton = screenRootElement.querySelector('[data-wallet-style="' + walletSelectedStyle + '"]');
      if (focusButton) { focusButton.focus(); }
    });
  });
}
