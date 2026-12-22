"use strict";
/* Send screen (#/enviar): one order per store, one store at a time ("2 de 2"). The app inbox is the way the app
   suggests; WhatsApp stays as the other way (and the only one for pharmacies). A store leaves the bag once its order
   went. "Meus pedidos" and the tracking screen are in screen_order_track.js. */

/* In memory only: the batch holds name and address, so a reload drops it (the bag itself stays). */
var ORDER_SEND_BATCH = null;
var ORDER_SEND_CUSTOMER = null;

function startOrderSendBatch(sendBatch, customer) {
  ORDER_SEND_BATCH = sendBatch;
  ORDER_SEND_CUSTOMER = customer;
}

function findSendStep(businessSlug) {
  if (!ORDER_SEND_BATCH) { return null; }
  return ORDER_SEND_BATCH.steps.find(function (sendStep) { return sendStep.businessSlug === businessSlug; }) || null;
}

/* Marks the store as sent and takes its items out of the bag (first send only). Sending is not a sale: the owner
   dashboard counts the order only when the store marks it delivered (screen_owner_inbox.js; bug 10/12). */
function completeSendStep(businessSlug, channel, appOrderCode) {
  var markResult = markBatchStepSent(ORDER_SEND_BATCH, businessSlug, channel, Date.now(), appOrderCode);
  if (markResult.code !== "SUCCESS_STEP_SENT" && markResult.code !== "SUCCESS_STEP_RESENT") { return markResult.code; }
  ORDER_SEND_BATCH = markResult.batch;
  if (markResult.code === "SUCCESS_STEP_SENT") {
    var removeResult = removeBusinessFromCartState(CURRENT_CART_STATE, businessSlug);
    if (removeResult.code === "SUCCESS_BUSINESS_REMOVED") { replaceCurrentCartState(removeResult.cartState); }
  }
  return markResult.code;
}

/* Step 1 of "Pedir pelo app": locks the step ("Enviando…"). Two quick taps never place two orders. */
function beginSendStepByApp(businessSlug) {
  var sendStep = findSendStep(businessSlug);
  if (!sendStep || !sendStep.canUseApp) { return { code: "ERROR_STEP_NOT_SENDABLE" }; }
  var lockResult = beginBatchStepSending(ORDER_SEND_BATCH, businessSlug);
  if (lockResult.code !== "SUCCESS_STEP_SENDING") { return lockResult; }
  ORDER_SEND_BATCH = lockResult.batch;
  return lockResult;
}

/* Step 2: places the order in the store's inbox and marks the step; on failure the lock is undone. */
function finishSendStepByApp(businessSlug) {
  var sendStep = findSendStep(businessSlug);
  var blockReason = sendStep && sendStep.status === "sending" ? getSendStepBlockReason(sendStep) : "";
  var orderResult = blockReason
    ? { code: "ERROR_STEP_UNAVAILABLE", reason: blockReason }
    : sendStep && sendStep.status === "sending"
    ? buildAppOrderFromStep(sendStep, ORDER_SEND_CUSTOMER, Date.now(), createUniqueAppOrderCode()) : { code: "ERROR_STEP_NOT_SENDING" };
  if (orderResult.code === "SUCCESS_APP_ORDER_BUILT" && saveAppOrder(orderResult.appOrder) !== "SUCCESS_ORDER_SAVED") { orderResult = { code: "ERROR_ORDER_NOT_SAVED" }; }
  if (orderResult.code !== "SUCCESS_APP_ORDER_BUILT") {
    var cancelResult = cancelBatchStepSending(ORDER_SEND_BATCH, businessSlug);
    if (cancelResult.code === "SUCCESS_SENDING_CANCELLED") { ORDER_SEND_BATCH = cancelResult.batch; }
    return orderResult;
  }
  completeSendStep(businessSlug, "app", orderResult.appOrder.orderCode);
  return { code: "SUCCESS_SENT_BY_APP", appOrder: orderResult.appOrder };
}

function formatSendClock(timeMs) {
  var timeDate = new Date(timeMs);
  return String(timeDate.getHours()).padStart(2, "0") + ":" + String(timeDate.getMinutes()).padStart(2, "0");
}

function buildSendStepTotalText(sendStep) {
  return formatPriceCentsAsBRL(sendStep.totalCents) + (sendStep.isFeeToAgree ? " + entrega a combinar" : "") +
    " · " + (sendStep.deliveryMode === "delivery" ? "entrega" : "retirada") + " · " + sendStep.paymentMethodName;
}

/* Each store's order is a comanda that comes out of the printer at the top of the list ("Comanda 1 de 2"), with a
   torn bottom edge (from the vault prompt "receipt coming out of the printer"). No paid stamp: the app takes no
   payment; each store charges its own part. */
function buildReceiptBodyHtml(sendStep, stepNumber, totalCount) {
  var itemLines = sendStep.items.map(function (cartItem) {
    var addonNames = (cartItem.selectedAddons || []).map(function (addon) { return addon.addonName; });
    return '<li class="receipt-line"><span class="receipt-line-name">' + escapeHtmlText(cartItem.quantity + "× " + cartItem.productName) +
      (addonNames.length ? '<span class="receipt-line-detail">com ' + escapeHtmlText(addonNames.join(", ")) + "</span>" : "") + "</span>" +
      '<span class="receipt-leader" aria-hidden="true"></span><span class="receipt-line-price">' + formatPriceCentsAsBRL(calculateItemTotalCents(cartItem)) + "</span></li>";
  }).join("");
  var feeText = sendStep.deliveryMode !== "delivery" ? "retirada" : (sendStep.isFeeToAgree ? "a combinar" : (sendStep.deliveryFeeCents > 0 ? formatPriceCentsAsBRL(sendStep.deliveryFeeCents) : "grátis"));
  return '<p class="receipt-number">Comanda ' + stepNumber + " de " + totalCount + "</p>" +
    '<h2 class="send-step-title">' + escapeHtmlText(sendStep.businessName) + "</h2>" +
    '<ul class="receipt-lines">' + itemLines + "</ul>" +
    '<p class="receipt-row"><span>' + (sendStep.deliveryMode === "delivery" ? "Entrega" : "Retirada no balcão") + "</span><span>" + escapeHtmlText(feeText) + "</span></p>" +
    '<p class="receipt-row"><span>Pagamento na loja</span><span>' + escapeHtmlText(sendStep.paymentMethodName) + "</span></p>" +
    '<p class="receipt-row receipt-total"><span>Total</span><span>' + formatPriceCentsAsBRL(sendStep.totalCents) + (sendStep.isFeeToAgree ? " + entrega" : "") + "</span></p>";
}

function buildSentStepHtml(sendStep, stepNumber, totalCount) {
  var businessSlug = escapeHtmlText(sendStep.businessSlug);
  var footerHtml;
  if (sendStep.sentChannel === "app") {
    var appOrder = findAppOrderByCode(sendStep.appOrderId);
    var customerStatus = describeAppOrderForCustomer(appOrder);
    footerHtml = '<div class="send-step-head"><span class="send-chip send-chip-done">✓ Enviado pelo app</span><span class="receipt-code">Pedido ' + escapeHtmlText(sendStep.appOrderId) + "</span></div>" +
      (appOrder ? '<p class="send-step-status" data-status-kind="' + customerStatus.statusKind + '"><strong>' + escapeHtmlText(customerStatus.statusText) + "</strong> " + escapeHtmlText(customerStatus.detailText) + "</p>" +
        '<a class="ghost-button send-step-again" href="#/pedido/' + escapeHtmlText(appOrder.orderCode) + '">Acompanhar este pedido</a>' : "");
  } else {
    footerHtml = '<div class="send-step-head"><span class="send-chip send-chip-done">✓ Você marcou como enviado no WhatsApp</span><span class="receipt-code">às ' + formatSendClock(sendStep.sentAtMs) + "</span></div>" +
      '<p class="send-step-status send-step-customer-mark">Quem deu baixa foi você, não a loja. Isso não significa que a loja recebeu: nos pedidos feitos pelo app é a própria loja que confirma o recebimento.</p>' +
      '<a class="ghost-button send-step-again" href="#/pedido-gerado/' + businessSlug + '">Ver a mensagem ou mandar de novo</a>';
  }
  return '<li class="send-step receipt is-sent" data-step-slug="' + businessSlug + '">' + buildReceiptBodyHtml(sendStep, stepNumber, totalCount) +
    '<div class="receipt-footer">' + footerHtml + "</div></li>";
}

function buildPendingStepHtml(sendStep, stepNumber, totalCount, isNextStep) {
  var blockReason = getSendStepBlockReason(sendStep);
  var businessSlug = escapeHtmlText(sendStep.businessSlug);
  var countText = totalCount > 1 ? " (" + stepNumber + " de " + totalCount + ")" : "";
  var isSending = sendStep.status === "sending";
  var actionsHtml = blockReason
    ? '<p class="send-step-blocked" role="alert"><strong>Esta loja não pode receber agora.</strong> ' + escapeHtmlText(blockReason) + " Os itens continuam na sacola; a outra loja segue normalmente.</p>" +
      '<a class="ghost-button send-step-button" href="#/carrinho">Ajustar na sacola</a>'
    : sendStep.canUseApp
    ? '<button type="button" class="' + (isNextStep || isSending ? "primary-button" : "ghost-button") + ' send-step-button" data-send-app="' + businessSlug + '"' +
      (isSending ? ' disabled aria-busy="true"' : "") + ">" + (isSending ? "Enviando…" : "Pedir pelo app" + countText) + "</button>" +
      '<p class="send-step-alt">ou <a href="#/pedido-gerado/' + businessSlug + '">mandar pelo WhatsApp</a></p>'
    : '<a class="' + (isNextStep ? "primary-button" : "ghost-button") + ' send-step-button whatsapp-send-button" href="#/pedido-gerado/' + businessSlug + '">Enviar no WhatsApp' + countText + "</a>" +
      '<p class="send-step-alt">Farmácias recebem pedido só pelo WhatsApp.</p>';
  return '<li class="send-step receipt' + (isNextStep ? " is-next" : "") + (isSending ? " is-sending" : "") + (blockReason ? " is-blocked" : "") + '" data-step-slug="' + businessSlug + '">' +
    (isNextStep && !blockReason ? '<span class="send-chip send-chip-next receipt-flag">' + (totalCount > 1 ? "próxima" : "falta enviar") + "</span>" : "") +
    buildReceiptBodyHtml(sendStep, stepNumber, totalCount) + '<div class="receipt-footer">' + actionsHtml + "</div></li>";
}

function buildHeldStoresHtml(heldStores) {
  if (!heldStores || heldStores.length === 0) { return ""; }
  return '<div class="closed-notice send-held">' + heldStores.map(function (heldStore) {
    if (heldStore.reason) { return escapeHtmlText(heldStore.businessName + " — " + heldStore.reason); }
    return escapeHtmlText(heldStore.businessName) + " está fechado" + (heldStore.nextOpeningLabel ? " (" + escapeHtmlText(heldStore.nextOpeningLabel) + ")" : "") +
      ": o pedido dessa loja continua guardado na sacola.";
  }).join("<br>") + "</div>";
}

/* "Pedir pelo app": Enviando… (locked) → Enviado ✓ → the comanda shows as sent and the next one is up. */
var SEND_FEEDBACK_DELAY_MS = 650;

/* Why a store cannot be sent right now (closed, or an item sold out after the review), or "" when it can. Only that
   store is blocked: its items stay in the bag and the other stores keep going. */
function getSendStepBlockReason(step) {
  /* A WhatsApp step already marked as sent is checked too: opening WhatsApp again ("mandar de novo") must not get around a closed
     store or a sold-out item. The earlier mark stays. An app order is never reopened, so it is never blocked here. */
  if (!step || step.sentChannel === "app") { return ""; }
  var business = findDemoBusinessBySlug(step.businessSlug);
  if (!business) { return ""; }
  var availability = checkOrderAvailability(business, step.items);
  if (availability.code === "SUCCESS_BUSINESS_ACCEPTS_ORDER") { return ""; }
  return availability.reason || (business.businessName + " não está aceitando pedidos agora.");
}

function requireAvailableStep(step) {
  var blockReason = getSendStepBlockReason(step);
  if (!blockReason) { return true; }
  showToastMessage(blockReason + " Os itens continuam na sacola.");
  var screenRootElement = document.getElementById("screen-root");
  if (window.location.hash === "#/enviar" && screenRootElement) { renderOrderSendScreen(screenRootElement); }
  else { window.location.hash = ORDER_SEND_BATCH ? "#/enviar" : "#/carrinho"; }
  return false;
}

function handleSendByAppClick(screenRootElement, sendButton) {
  var businessSlug = sendButton.getAttribute("data-send-app");
  if (!requireAvailableStep(findSendStep(businessSlug))) { return; }
  var lockResult = beginSendStepByApp(businessSlug);
  if (lockResult.code !== "SUCCESS_STEP_SENDING") { return; } /* already sending or sent: the second tap does nothing */
  var stepElement = sendButton.closest(".send-step");
  sendButton.disabled = true;
  sendButton.setAttribute("aria-busy", "true");
  sendButton.textContent = "Enviando…";
  if (stepElement) { stepElement.classList.add("is-sending"); }
  var feedbackDelayMs = readPrefersReducedMotion() ? 150 : SEND_FEEDBACK_DELAY_MS;
  window.setTimeout(function () {
    var sendResult = finishSendStepByApp(businessSlug);
    var isOnScreen = document.body.contains(sendButton);
    if (sendResult.code !== "SUCCESS_SENT_BY_APP") {
      if (isOnScreen) { renderOrderSendScreen(screenRootElement); }
      showToastMessage(sendResult.code === "ERROR_STEP_UNAVAILABLE" ? sendResult.reason + " O pedido não foi enviado. Os itens continuam na sacola." : "Não deu para enviar pelo app. Tente de novo ou pelo WhatsApp.");
      return;
    }
    if (!isOnScreen) { return; }
    sendButton.removeAttribute("aria-busy");
    sendButton.textContent = "Enviado ✓";
    sendButton.classList.add("is-sent");
    showToastMessage("Pedido " + sendResult.appOrder.orderCode + " enviado para " + sendResult.appOrder.businessName + ".");
    window.setTimeout(function () {
      if (!document.body.contains(screenRootElement) || window.location.hash !== "#/enviar") { return; }
      renderOrderSendScreen(screenRootElement);
      var nextButton = screenRootElement.querySelector(".send-step.is-next .send-step-button") || screenRootElement.querySelector(".send-actions a");
      if (nextButton) { nextButton.focus(); }
    }, feedbackDelayMs);
  }, feedbackDelayMs);
}

function resetCheckoutAfterSending() {
  ORDER_SEND_BATCH = null;
  ORDER_SEND_CUSTOMER = null;
  LAST_GENERATED_ORDER = null;
  CHECKOUT_DRAFT = createCheckoutDraftFromDevice();
  CHECKOUT_STORE_CHOICES = {};
  storeDemoWhatsappNumber("");
}

/* The comandas print once when the screen opens; redraws after a send do not print them all again. */
var ORDER_SEND_PRINTED_BATCH = null;

/* A batch that no longer matches the bag is dropped (name, address and choices stay in the bag's form), so the
   customer reviews the bag again instead of sending an old order. */
function dropStaleOrderSendBatch() {
  if (!ORDER_SEND_BATCH || isBatchInSyncWithCart(ORDER_SEND_BATCH, CURRENT_CART_STATE)) { return false; }
  var wasStarted = ORDER_SEND_BATCH.steps.some(function (sendStep) { return sendStep.status === "sent"; });
  ORDER_SEND_BATCH = null;
  ORDER_SEND_CUSTOMER = null;
  LAST_GENERATED_ORDER = null;
  showToastMessage(wasStarted ? "A sacola mudou. Confira as lojas que faltam e envie de novo." : "A sacola mudou. Confira e envie de novo.");
  return true;
}

function renderOrderSendScreen(screenRootElement) {
  dropStaleOrderSendBatch();
  if (!ORDER_SEND_BATCH) { window.location.hash = "#/carrinho"; return; }
  var isFirstPrint = ORDER_SEND_PRINTED_BATCH !== ORDER_SEND_BATCH.steps[0].messageText;
  ORDER_SEND_PRINTED_BATCH = ORDER_SEND_BATCH.steps[0].messageText;
  var progress = summarizeBatchProgress(ORDER_SEND_BATCH);
  var sendSteps = ORDER_SEND_BATCH.steps;
  /* A blocked store is never "the next one": the first store that can go is. */
  progress.nextStep = sendSteps.find(function (sendStep) { return sendStep.status === "pending" && !getSendStepBlockReason(sendStep); }) || null;
  var hasAppOrders = sendSteps.some(function (sendStep) { return sendStep.sentChannel === "app"; });
  var stepsHtml = sendSteps.map(function (sendStep, stepIndex) {
    if (sendStep.status === "sent") { return buildSentStepHtml(sendStep, stepIndex + 1, sendSteps.length); }
    return buildPendingStepHtml(sendStep, stepIndex + 1, sendSteps.length, progress.nextStep === sendStep);
  }).join("");
  /* The summary keeps apart what the app can vouch for (orders placed in the store's inbox) from what the customer marked
     by hand (WhatsApp: the app cannot see it) - bug 18/12: it said "pelo app" with zero app orders. */
  var appSentCount = sendSteps.filter(function (sendStep) { return sendStep.sentChannel === "app"; }).length;
  var whatsappMarkedCount = sendSteps.filter(function (sendStep) { return sendStep.sentChannel === "whatsapp"; }).length;
  var doneLines = [];
  if (appSentCount > 0) { doneLines.push("Pelo app: " + appSentCount + (appSentCount === 1 ? " pedido chegou" : " pedidos chegaram") + " na caixa da loja. A loja ainda marca quando recebe; você acompanha em Meus pedidos."); }
  if (whatsappMarkedCount > 0) { doneLines.push("No WhatsApp: você marcou " + whatsappMarkedCount + (whatsappMarkedCount === 1 ? " pedido" : " pedidos") + " como enviado" + (whatsappMarkedCount === 1 ? "" : "s") + ". O app não vê o WhatsApp, então não sabe se a loja recebeu; a conversa segue lá."); }
  var doneHtml = progress.isComplete
    ? '<div class="send-done" role="status"><p class="send-done-title">Pronto! ' + (progress.totalCount > 1 ? "Os " + progress.totalCount + " pedidos foram dados como enviados." : "Pedido dado como enviado.") + "</p>" +
      doneLines.map(function (doneLine) { return "<p>" + escapeHtmlText(doneLine) + "</p>"; }).join("") + "<p>Cada loja cobra a parte dela.</p></div>"
    : "";
  screenRootElement.innerHTML = '<div class="screen-header"><a class="back-button" href="#/carrinho" aria-label="Voltar para a sacola">←</a>' +
    '<h1 class="screen-title">Enviar pedidos</h1></div>' +
    '<div class="send-progress"><p class="send-progress-text">' + progress.sentCount + " de " + progress.totalCount + (progress.totalCount === 1 ? " enviado" : " enviados") + "</p>" +
    '<div class="send-progress-bar" role="progressbar" aria-label="Pedidos enviados" aria-valuemin="0" aria-valuemax="' + progress.totalCount + '" aria-valuenow="' + progress.sentCount + '">' +
    '<span style="width:' + Math.round(100 * progress.sentCount / Math.max(1, progress.totalCount)) + '%"></span></div></div>' +
    doneHtml + '<div class="receipt-printer" aria-hidden="true"><span class="receipt-printer-slot"></span></div>' +
    '<ol class="send-steps receipt-stack' + (isFirstPrint ? " is-printing" : "") + '">' + stepsHtml + "</ol>" + buildHeldStoresHtml(ORDER_SEND_BATCH.heldStores) +
    (progress.isComplete ? "" : '<p class="send-hint">Os itens das lojas que faltam enviar continuam na sacola. No WhatsApp, tocar em “Já enviei pelo WhatsApp” tira a comanda da sacola. Isso não confirma o recebimento pela loja.</p>') +
    '<div class="send-actions">' + (hasAppOrders ? '<a class="' + (progress.isComplete ? "primary-button" : "ghost-button") + '" href="#/meus-pedidos">Acompanhar meus pedidos</a>' : "") +
    (progress.isComplete ? '<a class="ghost-button" href="#/" id="send-new-order-link">Começar outro pedido</a>' : "") + "</div>" +
    '<div class="demo-footer-note">Demonstração: o pedido pelo app chega no Painel do dono de cada loja, neste mesmo aparelho. Abra em outra aba para marcar os passos e ver o status mudar aqui.</div>';

  screenRootElement.querySelectorAll("[data-send-app]").forEach(function (sendButton) {
    sendButton.addEventListener("click", function () { handleSendByAppClick(screenRootElement, sendButton); });
  });
  var newOrderLink = document.getElementById("send-new-order-link");
  if (newOrderLink) { newOrderLink.addEventListener("click", resetCheckoutAfterSending); }
  watchAppOrdersFromOtherTabs(function () { if (document.body.contains(screenRootElement)) { renderOrderSendScreen(screenRootElement); } });
}
