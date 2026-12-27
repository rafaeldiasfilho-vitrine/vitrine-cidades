"use strict";
/* Generated order message: preview, send to the presenter's own WhatsApp (demo), copy. */

/* Per-tab sessionStorage only: the next merchant in a demo must never see or receive the previous number. */
var DEMO_WHATSAPP_STORAGE_KEY = "vitrine_demo_whatsapp_number_v1";

function readStoredDemoWhatsappNumber() {
  try { return window.sessionStorage.getItem(DEMO_WHATSAPP_STORAGE_KEY) || ""; } catch (storageError) { return ""; }
}

function storeDemoWhatsappNumber(whatsappNumber) {
  try {
    if (whatsappNumber) { window.sessionStorage.setItem(DEMO_WHATSAPP_STORAGE_KEY, whatsappNumber); }
    if (!whatsappNumber) { window.sessionStorage.removeItem(DEMO_WHATSAPP_STORAGE_KEY); }
  } catch (storageError) { /* private mode: the number lives only on this screen */ }
}

/* Never the business number from the demo data (fictitious): only a number the presenter typed. */
function buildDemoSendBlockHtml(demoWhatsappNumber, messageText) {
  var linkResult = demoWhatsappNumber ? buildWhatsappShareLink(demoWhatsappNumber, messageText) : { code: "ERROR_NO_DEMO_NUMBER" };
  if (linkResult.code === "SUCCESS_LINK_BUILT") {
    return '<a class="primary-button whatsapp-send-button" href="' + escapeHtmlText(linkResult.linkUrl) + '" target="_blank" rel="noopener">Abrir WhatsApp com a mensagem</a>' +
      '<p class="muted-text" style="margin:0 16px 10px; text-align:center">Teste: vai para ' + escapeHtmlText(maskDemoWhatsappNumber(demoWhatsappNumber)) +
      ' · <button type="button" class="link-button" id="change-demo-number-button">trocar número</button></p>';
  }
  return '<form id="demo-number-form" novalidate><div class="field-group"><label class="field-label" for="demo-number-input">Para testar: seu WhatsApp recebe o pedido</label>' +
    '<input id="demo-number-input" class="field-input" type="tel" inputmode="tel" autocomplete="off" placeholder="DDD + número" aria-describedby="demo-number-hint demo-number-error">' +
    '<span class="muted-text block-text" id="demo-number-hint">O número fica só nesta aba e some ao fechar ou ao trocar.</span>' +
    '<div class="field-error-text" id="demo-number-error" role="alert"></div></div>' +
    '<button type="submit" class="primary-button whatsapp-send-button">Usar este número</button></form>';
}

/* #/pedido-gerado/<loja>: the WhatsApp message of one store of the send batch (screen_order_send.js). */
function renderOrderMessageScreen(screenRootElement, routeParam) {
  dropStaleOrderSendBatch();
  var sendStep = routeParam ? findSendStep(routeParam) : null;
  if (routeParam && !sendStep) { window.location.hash = ORDER_SEND_BATCH ? "#/enviar" : "#/carrinho"; return; }
  var messageSlug = sendStep ? sendStep.businessSlug : (LAST_GENERATED_ORDER && LAST_GENERATED_ORDER.businessSlug);
  var isBlockedNow = function () {
    /* Pedido que já foi pelo app não reabre por aqui (rota direta, voltar, ou enviado com a tela aberta). */
    var byApp = ORDER_SEND_BATCH && findSendStep(messageSlug);
    if (byApp && byApp.sentChannel === "app") {
      var appOrder = findAppOrderByCode(byApp.appOrderId);
      window.location.replace(appOrder ? "#/pedido/" + appOrder.orderCode : "#/enviar");
      showToastMessage("Esse pedido já foi feito pelo app. Acompanhe por aqui.");
      return true;
    }
    var blocked = typeof isWhatsappBlocked === "function" && (isWhatsappBlocked(messageSlug) || Boolean(sendStep && findSendStep(messageSlug) && findSendStep(messageSlug).status === "sending"));
    if (blocked) { window.location.hash = "#/enviar"; showToastMessage("O envio pelo app ficou sem resposta. Confira antes de mandar por outro caminho."); return true; }
    /* Revisão velha não abre o WhatsApp nem copia: o pedido pode já ter ido por outra aba. */
    var current = sendStep && findSendStep(messageSlug);
    if (current && current.status !== "sent" && !isReviewStillValid(current)) { returnToBagForNewReview(SEND_REVIEW_STALE_TEXT); return true; }
    return false;
  };
  if (isBlockedNow()) { return; }
  /* Loja fechada ou item acabado não abre o WhatsApp, mas a pessoa ainda registra o que já mandou: sem redirecionar,
     o link dá lugar ao motivo e a sacola fica como está. */
  var blockReason = getSendStepBlockReason(sendStep);
  if (sendStep) { LAST_GENERATED_ORDER = { messageText: sendStep.messageText, businessName: sendStep.businessName, businessSlug: sendStep.businessSlug }; }
  if (!LAST_GENERATED_ORDER) { window.location.hash = ORDER_SEND_BATCH ? "#/enviar" : "#/carrinho"; return; }
  var isBatchStep = Boolean(sendStep);
  var isAlreadySent = isBatchStep && sendStep.status === "sent";
  var messageAsHtml = escapeHtmlText(LAST_GENERATED_ORDER.messageText).replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>");
  screenRootElement.innerHTML = '<div class="screen-header"><a class="back-button" href="' + (isBatchStep ? "#/enviar" : "#/carrinho") + '" aria-label="Voltar">←</a>' +
    '<h1 class="screen-title">Mensagem pronta</h1></div>' +
    '<p class="muted-text" style="margin:0 16px">É assim que o pedido chega no WhatsApp de ' + escapeHtmlText(LAST_GENERATED_ORDER.businessName) + ":</p>" +
    /* The message comes out of a printer slot like a comanda (21st receipt-checkout reference); still text, not an image. */
    '<div class="whatsapp-preview-backdrop"><div class="print-slot" aria-hidden="true"></div><div class="whatsapp-bubble">' + messageAsHtml + "</div></div>" +
    (blockReason ? '<p class="send-step-blocked" role="alert"><strong>Não dá para abrir o WhatsApp agora.</strong> ' + escapeHtmlText(blockReason) + " " + (isAlreadySent ? "Você já marcou esta comanda como enviada; isso continua valendo. Dá para ver e copiar a mensagem." : "Os itens continuam na sacola. Se você já mandou esta mensagem, pode confirmar abaixo.") + "</p>"
      : buildDemoSendBlockHtml(readStoredDemoWhatsappNumber(), LAST_GENERATED_ORDER.messageText)) +
    (isBatchStep && !isAlreadySent ? '<p class="muted-text send-mark-hint">Abrir o WhatsApp não envia nada: é só tocar em enviar lá. Depois de mandar, volte e confirme aqui. Quem confirma é você; isso não vale como "Recebido pela loja".</p>' +
      '<button type="button" class="ghost-button send-confirm-button" id="mark-sent-button">Já enviei pelo WhatsApp</button>' : "") +
    (isAlreadySent ? '<p class="send-mark-hint" role="status">✓ Você marcou como enviado. Pode mandar de novo se precisar.</p>' : "") +
    '<div style="display:flex; gap:8px; justify-content:center; margin-bottom:10px">' +
    '<button class="ghost-button" id="copy-message-button">Copiar mensagem</button>' +
    (isBatchStep ? '<a class="ghost-button" href="#/enviar">Voltar para os envios</a>' : '<a class="ghost-button" href="#/">Voltar ao início</a>') + "</div>" +
    '<div class="demo-footer-note">Demonstração: o número do comércio é fictício. O pedido de teste vai só para o número que você digitar.</div>';

  var numberForm = document.getElementById("demo-number-form");
  if (numberForm) {
    document.getElementById("demo-number-input").addEventListener("input", function (inputEvent) {
      inputEvent.target.removeAttribute("aria-invalid");
      var numberErrorElement = document.getElementById("demo-number-error");
      numberErrorElement.textContent = "";
      numberErrorElement.classList.remove("error-visible");
    });
    numberForm.addEventListener("submit", function (submitEvent) {
      submitEvent.preventDefault();
      var numberInput = document.getElementById("demo-number-input");
      var numberResult = normalizeDemoWhatsappNumber(numberInput.value);
      if (numberResult.code !== "SUCCESS_NUMBER_NORMALIZED") {
        var numberError = document.getElementById("demo-number-error");
        numberError.textContent = "Digite um celular brasileiro com DDD, por exemplo 17 99999 9999.";
        numberError.classList.add("error-visible");
        numberInput.setAttribute("aria-invalid", "true");
        numberInput.focus();
        return;
      }
      storeDemoWhatsappNumber(numberResult.whatsappNumber);
      renderOrderMessageScreen(screenRootElement, routeParam);
      var sendLink = screenRootElement.querySelector("a.whatsapp-send-button");
      if (sendLink) { sendLink.focus(); }
    });
  }
  var changeNumberButton = document.getElementById("change-demo-number-button");
  if (changeNumberButton) {
    changeNumberButton.addEventListener("click", function () {
      storeDemoWhatsappNumber("");
      renderOrderMessageScreen(screenRootElement, routeParam);
      var numberInputAfterReset = document.getElementById("demo-number-input");
      if (numberInputAfterReset) { numberInputAfterReset.focus(); }
    });
  }
  document.getElementById("copy-message-button").addEventListener("click", function () {
    if (isBlockedNow()) { return; }
    copyTextWithClipboardApi(navigator.clipboard, LAST_GENERATED_ORDER.messageText).then(function (copyResult) {
      showToastMessage(copyResult.code === "SUCCESS_TEXT_COPIED" ? "Mensagem copiada." : "Não deu para copiar. Selecione o texto e copie manualmente.");
    });
  });
  /* Abrir o WhatsApp, copiar ou voltar não dá baixa em nada: só "Já enviei pelo WhatsApp". No toque tudo é conferido
     de novo (envio pelo app sem resposta, revisão velha, loja fechada ou item acabado). */
  var openLinkElement = screenRootElement.querySelector("a.whatsapp-send-button");
  if (openLinkElement) {
    openLinkElement.addEventListener("click", function (clickEvent) {
      if (isBlockedNow()) { clickEvent.preventDefault(); return; }
      if (!getSendStepBlockReason(sendStep && findSendStep(sendStep.businessSlug))) { return; }
      clickEvent.preventDefault();
      renderOrderMessageScreen(screenRootElement, routeParam);
      showToastMessage("O WhatsApp não foi aberto: a loja mudou. Os itens continuam na sacola.");
    });
  }
  var markSentButton = document.getElementById("mark-sent-button");
  if (markSentButton) {
    markSentButton.addEventListener("click", function () {
      if (isBlockedNow()) { return; }
      confirmWhatsappSent(sendStep.businessSlug).then(function () { window.location.hash = "#/enviar"; });
    });
  }
}
