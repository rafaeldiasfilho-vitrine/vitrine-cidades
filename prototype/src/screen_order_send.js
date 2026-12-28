"use strict";
/* Send screen (#/enviar): one order per store, one store at a time ("2 de 2"). The app inbox is the way the app
   suggests; WhatsApp stays as the other way (and the only one for pharmacies). A store leaves the bag once its order
   went. "Meus pedidos" and the tracking screen are in screen_order_track.js. */

/* In memory only: the batch holds name and address, so a reload drops it (the bag itself stays). */
var ORDER_SEND_BATCH = null;
var ORDER_SEND_CUSTOMER = null;
/* Modo (servidor ou demonstração) em que o pedido foi revisado. Se mudar, revisa de novo. */
var ORDER_SEND_SERVER_MODE = false;
/* Aviso que fica na comanda depois de um envio ao servidor que não fechou. */
var ORDER_SEND_NOTICES = {};

function startOrderSendBatch(sendBatch, customer) {
  ORDER_SEND_BATCH = sendBatch;
  ORDER_SEND_CUSTOMER = customer;
  ORDER_SEND_SERVER_MODE = typeof isServerMode === "function" && isServerMode();
  /* A revisão vale para o estado de cada loja neste momento: depois de um envio ou cancelamento, não vale mais. */
  sendBatch.steps.forEach(function (sendStep) { sendStep.reviewEpoch = typeof viewSendGate === "function" ? viewSendGate(sendStep.businessSlug).epoch : 0; });
  if (ORDER_SEND_SERVER_MODE) { sendBatch.steps.forEach(function (sendStep) { sendStep.sendIntent = newSendIntent(sendStep.businessSlug); }); }
  ORDER_SEND_NOTICES = {};
}

function findSendStep(businessSlug) {
  if (!ORDER_SEND_BATCH) { return null; }
  return ORDER_SEND_BATCH.steps.find(function (sendStep) { return sendStep.businessSlug === businessSlug; }) || null;
}

/* Marks the store as sent and takes its items out of the bag (first send only). Sending is not a sale: the owner
   dashboard counts the order only when the store marks it delivered (screen_owner_inbox.js; bug 10/12). */
function removeSentFromBag(businessSlug, sentItems, sendKey) {
  if (debitCartLines(businessSlug, listSentLines(sentItems), sendKey)) { return; }
  var consumedState = consumeSentLines(CURRENT_CART_STATE, businessSlug, listSentLines(sentItems), sendKey).cartState;
  /* Sem gravar, a baixa vale ao menos nesta aba, como antes. */
  if (replaceCurrentCartState(consumedState) === false) { CURRENT_CART_STATE = consumedState; }
}

/* O item da revisão ainda está igual na sacola guardada? Outra aba (ou uma versão antiga do app) pode ter enviado. */
function isStepStillInBag(sendStep) {
  if (typeof loadCartStateFromStorage !== "function") { return true; }
  loadCartStateFromStorage();
  var inBag = CURRENT_CART_STATE.items.filter(function (cartItem) { return cartItem.businessSlug === sendStep.businessSlug; });
  return JSON.stringify(inBag) === JSON.stringify(sendStep.items);
}

function isReviewStillValid(sendStep) {
  var isSameTurn = typeof viewSendGate !== "function" || viewSendGate(sendStep.businessSlug).epoch === sendStep.reviewEpoch;
  return isSameTurn && isStepStillInBag(sendStep);
}

function completeSendStep(businessSlug, channel, appOrderCode) {
  if (channel === "whatsapp" && typeof isWhatsappBlocked === "function" && isWhatsappBlocked(businessSlug)) { return "ERROR_SEND_UNANSWERED"; }
  var markResult = markBatchStepSent(ORDER_SEND_BATCH, businessSlug, channel, Date.now(), appOrderCode);
  if (markResult.code !== "SUCCESS_STEP_SENT" && markResult.code !== "SUCCESS_STEP_RESENT") { return markResult.code; }
  ORDER_SEND_BATCH = markResult.batch;
  if (markResult.code === "SUCCESS_STEP_SENT" && channel !== "app-server") {
    var sentStep = findSendStep(businessSlug);
    removeSentFromBag(businessSlug, sentStep.items, channel + ":" + (appOrderCode || sentStep.reviewEpoch));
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

/* Step 2 with the test server: same order, written to the database. Never rejects; on failure the lock is undone. */
function finishSendStepOnServer(businessSlug, reservation) {
  if (typeof usesCartDatabase === "function" && usesCartDatabase()) {
    return withCartLock(function () {}).then(function () { return sendReviewedStepToServer(businessSlug, reservation); }, function () {
      var cancelResult = cancelBatchStepSending(ORDER_SEND_BATCH, businessSlug);
      if (cancelResult.code === "SUCCESS_SENDING_CANCELLED") { ORDER_SEND_BATCH = cancelResult.batch; }
      /* Com o banco falhando, soltar a reserva também falha: o botão volta mesmo assim, nada saiu. */
      var notSent = function () { return { code: "ERROR_ORDER_NOT_SAVED" }; };
      return closeServerClaim(businessSlug, reservation.token, null).then(notSent, notSent);
    });
  }
  return sendReviewedStepToServer(businessSlug, reservation);
}
function sendReviewedStepToServer(businessSlug, reservation) {
  var sendStep = findSendStep(businessSlug);
  var blockReason = sendStep && sendStep.status === "sending" ? getSendStepBlockReason(sendStep) : "";
  /* As linhas vão junto da intenção: a baixa é feita no envio, só nelas. */
  if (sendStep && sendStep.sendIntent && sendStep.status === "sending") { sendStep.sendIntent.lines = listSentLines(sendStep.items); }
  var orderResult = blockReason ? { code: "ERROR_STEP_UNAVAILABLE", reason: blockReason }
    : sendStep && sendStep.status === "sending"
    ? buildAppOrderFromStep(sendStep, ORDER_SEND_CUSTOMER, Date.now(), createUniqueAppOrderCode()) : { code: "ERROR_STEP_NOT_SENDING" };
  var sending = orderResult.code === "SUCCESS_APP_ORDER_BUILT"
    ? sendOrderToServer(buildServerOrderBody(sendStep, orderResult.appOrder), sendStep.sendIntent, reservation, sendStep.reviewEpoch).catch(function () { return { code: "ERROR_SERVER_UNREACHABLE" }; })
    : Promise.resolve(orderResult).then(function (result) {
      var keep = function () { return result; };
      return closeServerClaim(businessSlug, reservation.token, null).then(keep, keep);
    });
  return sending.then(function (result) {
    if (result.code === "SUCCESS_SENT_BY_APP") {
      var markResult = markBatchStepSent(ORDER_SEND_BATCH, businessSlug, "app", Date.now(), result.appOrder.orderCode);
      if (markResult.batch) { ORDER_SEND_BATCH = markResult.batch; }
      return result;
    }
    var cancelResult = cancelBatchStepSending(ORDER_SEND_BATCH, businessSlug);
    if (cancelResult.code === "SUCCESS_SENDING_CANCELLED") { ORDER_SEND_BATCH = cancelResult.batch; }
    return result;
  });
}

/* A dúvida de um envio ao servidor vale por loja, em qualquer modo: a demonstração não pode dar baixa por cima. */
var SERVER_SEND_WAITING_TEXT = "O envio anterior para esta loja ficou sem resposta: o pedido pode ter chegado. Nada é enviado por aqui até conferir no modo com servidor.";

var SERVER_SEND_STARTING_TEXT = "Há um envio desta loja começando no modo com servidor, talvez em outra aba. Ainda não saiu pedido.";

function isSendWaitingForServer(businessSlug) {
  if (typeof hasUnansweredServerSend !== "function" || isServerStore(businessSlug)) { return false; }
  return hasUnansweredServerSend(businessSlug) || hasServerReservation(businessSlug);
}
function describeServerSendWaiting(businessSlug) { return hasUnansweredServerSend(businessSlug) ? SERVER_SEND_WAITING_TEXT : SERVER_SEND_STARTING_TEXT; }

/* Step 2: places the order in the store's inbox and marks the step; on failure the lock is undone. */
function finishSendStepByApp(businessSlug) {
  var reviewed = findSendStep(businessSlug);
  var gate = !reviewed || reviewed.status !== "sending" ? Promise.resolve("not-sending")
    : typeof isWhatsappBlocked === "function" && isWhatsappBlocked(businessSlug) ? findDeadThenBlocked(businessSlug)
    : claimLocalSend(businessSlug, reviewed.reviewEpoch);
  var saved = null;
  return gate.then(function (answer) {
    return withCartLock(function () { saved = saveLocalOrder(businessSlug, answer); return saved; })
      /* O pedido já está na loja: a baixa que não gravou fica anotada e sai na próxima vez. */
      .catch(function () { return saved && saved.code === "SUCCESS_SENT_BY_APP" ? saved : failSendStep(businessSlug); });
  }, function () { return failSendStep(businessSlug); });
}

/* Reserva de uma página que já fechou não trava a demonstração. */
function findDeadThenBlocked(businessSlug) {
  return reapDeadReservations(businessSlug).then(function () {
    return isWhatsappBlocked(businessSlug) ? "waiting" : claimLocalSend(businessSlug, findSendStep(businessSlug).reviewEpoch);
  });
}

/* Falha inesperada: solta o botão, sem dar baixa em nada. */
function failSendStep(businessSlug) {
  var markResult = cancelBatchStepSending(ORDER_SEND_BATCH, businessSlug);
  if (markResult.code === "SUCCESS_SENDING_CANCELLED") { ORDER_SEND_BATCH = markResult.batch; }
  return { code: "ERROR_ORDER_NOT_SAVED" };
}

function saveLocalOrder(businessSlug, gateAnswer) {
  var sendStep = findSendStep(businessSlug);
  var blockReason = sendStep && sendStep.status === "sending" ? getSendStepBlockReason(sendStep) : "";
  var orderResult = blockReason ? { code: "ERROR_STEP_UNAVAILABLE", reason: blockReason }
    : sendStep && sendStep.status === "sending"
    ? buildAppOrderFromStep(sendStep, ORDER_SEND_CUSTOMER, Date.now(), createUniqueAppOrderCode()) : { code: "ERROR_STEP_NOT_SENDING" };
  if (gateAnswer === "waiting") { orderResult = { code: "ERROR_SEND_UNANSWERED" }; }
  if (gateAnswer === "stale") { orderResult = { code: "ERROR_REVIEW_STALE" }; }
  if (orderResult.code === "SUCCESS_APP_ORDER_BUILT" && saveAppOrder(orderResult.appOrder) !== "SUCCESS_ORDER_SAVED") { orderResult = { code: "ERROR_ORDER_NOT_SAVED" }; }
  if (orderResult.code !== "SUCCESS_APP_ORDER_BUILT") {
    var cancelResult = cancelBatchStepSending(ORDER_SEND_BATCH, businessSlug);
    if (cancelResult.code === "SUCCESS_SENDING_CANCELLED") { ORDER_SEND_BATCH = cancelResult.batch; }
    return orderResult;
  }
  completeSendStep(businessSlug, "app", orderResult.appOrder.orderCode);
  return { code: "SUCCESS_SENT_BY_APP", appOrder: orderResult.appOrder };
}

/* Baixa por WhatsApp passa pelo mesmo portão. A mensagem em si é um ato da pessoa, fora do app. */
function confirmWhatsappSent(businessSlug) {
  var sendStep = findSendStep(businessSlug);
  var complete = function () { return completeSendStep(businessSlug, "whatsapp"); };
  if (!sendStep || sendStep.status === "sent") { return Promise.resolve(complete()); }
  return claimLocalSend(businessSlug, sendStep.reviewEpoch).catch(function () { return "unavailable"; }).then(function (answer) {
    if (answer === "unavailable") { showSendGateFailure(); return "ERROR_SEND_UNANSWERED"; }
    if (answer !== "ok") { showToastMessage(answer === "stale" ? SEND_REVIEW_STALE_TEXT : describeServerSendWaiting(businessSlug)); return "ERROR_SEND_UNANSWERED"; }
    var marked = null;
    return withCartLock(function () { marked = complete(); return marked; })
      .catch(function () { return marked === "SUCCESS_STEP_SENT" ? marked : "ERROR_SEND_UNANSWERED"; });
  });
}

/* Quem cancela segue com a própria revisão; as das outras abas deixam de valer. */
function showSendGateFailure() { showToastMessage("Não deu para conferir o envio neste aparelho. Nada foi mudado: tente de novo."); }

function cancelFromSendScreen(businessSlug) {
  return cancelServerReservations(businessSlug).then(function (epoch) {
    var cancelledStep = findSendStep(businessSlug);
    if (cancelledStep) { cancelledStep.reviewEpoch = epoch; }
    ORDER_SEND_NOTICES = {};
  }, showSendGateFailure);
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
  var businessSlug = escapeHtmlText(sendStep.businessSlug);
  var countText = totalCount > 1 ? " (" + stepNumber + " de " + totalCount + ")" : "";
  var isSending = sendStep.status === "sending";
  var blockReason = isSending ? "" : getSendStepBlockReason(sendStep);
  var isBlocked = sendStep.canUseApp && typeof isAppSendBlocked === "function" && isAppSendBlocked(sendStep.businessSlug);
  var isUnanswered = typeof hasUnansweredServerSend === "function" && hasUnansweredServerSend(sendStep.businessSlug);
  var isStarting = !isSending && typeof hasServerReservation === "function" && hasServerReservation(sendStep.businessSlug);
  var cancelHtml = isStarting && !isUnanswered ? '<p class="send-step-alt"><button type="button" class="link-button" data-send-cancel="' + businessSlug + '">Cancelar aquele envio e continuar aqui</button></p>' : "";
  var isUnconfirmable = typeof isUnconfirmableServerSend === "function" && isUnconfirmableServerSend(sendStep.businessSlug);
  var landedCode = typeof readLandedSend === "function" ? readLandedSend(sendStep.businessSlug) : null;
  var shownKey = typeof readServerSends === "function" ? ((readServerSends()[sendStep.businessSlug] || {}).key || "") : "";
  var noticeText = isUnconfirmable ? describeServerSendFailure({ code: "ERROR_SEND_UNCONFIRMABLE" })
    : landedCode ? describeServerSendFailure({ code: "ERROR_PREVIOUS_ORDER_SAVED", bagUntouched: true, appOrder: { orderCode: landedCode } })
    : ORDER_SEND_NOTICES[sendStep.businessSlug];
  var confirmHtml = (noticeText ? '<p class="send-step-alt" role="status">' + escapeHtmlText(noticeText) + "</p>" : "") +
    (isUnconfirmable ? '<p class="send-step-alt"><a href="#/loja/' + businessSlug + '">Ver o contato da loja</a> · <button type="button" class="link-button" data-send-release="' + businessSlug + '" data-send-key="' + escapeHtmlText(shownKey) + '">A loja confirmou que não chegou</button></p>' : "") +
    (landedCode ? '<p class="send-step-alt"><a href="#/meus-pedidos">Meus pedidos</a> · <button type="button" class="link-button" data-send-release="' + businessSlug + '" data-send-key="' + escapeHtmlText(shownKey) + '">Já conferi a sacola</button></p>' : "");
  var actionsHtml = sendStep.canUseApp && isSendWaitingForServer(sendStep.businessSlug)
    ? '<p class="send-step-alt" role="status">' + escapeHtmlText(describeServerSendWaiting(sendStep.businessSlug)) + "</p>" +
      '<a class="ghost-button send-step-button" href="?servidor=1#/carrinho">Voltar ao modo com servidor e conferir</a>' + cancelHtml
    : sendStep.canUseApp && !isBlocked
    ? '<button type="button" class="' + (isNextStep || isSending ? "primary-button" : "ghost-button") + ' send-step-button" data-send-app="' + businessSlug + '"' +
      (isSending || isUnconfirmable || landedCode ? " disabled" : "") + (isSending ? ' aria-busy="true"' : "") + ">" + (isSending ? "Enviando…" : "Pedir pelo app" + countText) + "</button>" +
      confirmHtml +
      (isStarting && !isUnanswered ? '<p class="send-step-alt">Há um envio desta loja começado em outra aba.</p>' + cancelHtml : "") +
      (isUnanswered || isStarting || isSending ? "" : '<p class="send-step-alt">ou <a href="#/pedido-gerado/' + businessSlug + '">mandar pelo WhatsApp</a></p>')
    : '<a class="' + (isNextStep ? "primary-button" : "ghost-button") + ' send-step-button whatsapp-send-button" href="#/pedido-gerado/' + businessSlug + '">Enviar no WhatsApp' + countText + "</a>" +
      '<p class="send-step-alt">' + (isBlocked ? "Esta loja não está no teste com servidor: aqui o pedido vai só pelo WhatsApp." : "Farmácia aparece só como diretório.") + "</p>";
  if (blockReason) {
    actionsHtml = '<p class="send-step-blocked" role="alert"><strong>Esta loja não pode receber agora.</strong> ' + escapeHtmlText(blockReason) + " Os itens continuam na sacola; a outra loja segue normalmente.</p>" +
      '<a class="ghost-button send-step-button" href="#/carrinho">Ajustar na sacola</a>' + confirmHtml;
  }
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

/* Por que a loja não pode receber agora (fechada, ou item que acabou depois da revisão), ou "" quando pode. Só ela
   trava. Comanda marcada no WhatsApp também é conferida, para "mandar de novo" não passar por cima; pedido que já foi
   pelo app não é reaberto. */
function getSendStepBlockReason(step) {
  if (typeof isCartEraseAsked === "function" && isCartEraseAsked()) { return "Antes, abra a Sacola e responda se ela deve ser apagada."; }
  if (!step || step.sentChannel === "app") { return ""; }
  var business = findDemoBusinessBySlug(step.businessSlug);
  if (!business) { return "Esta loja não está disponível agora."; }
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

var SEND_REVIEW_STALE_TEXT = "Este pedido já foi enviado, cancelado ou mudou em outra aba. Confira a sacola e revise antes de enviar.";

function returnToBagForNewReview(messageText) {
  ORDER_SEND_BATCH = null;
  window.location.hash = "#/carrinho";
  showToastMessage(messageText || "O modo de teste com servidor mudou neste aparelho. Revise o pedido antes de enviar.");
}

function handleSendByAppClick(screenRootElement, sendButton) {
  var businessSlug = sendButton.getAttribute("data-send-app");
  if (typeof isAppSendBlocked === "function" && isAppSendBlocked(businessSlug)) { renderOrderSendScreen(screenRootElement); return; }
  if (isSendWaitingForServer(businessSlug)) { var waitingText = describeServerSendWaiting(businessSlug); renderOrderSendScreen(screenRootElement); showToastMessage(waitingText); return; }
  var tapped = findSendStep(businessSlug);
  if (tapped && tapped.status !== "sent" && tapped.status !== "sending" && !isStepStillInBag(tapped)) { returnToBagForNewReview(SEND_REVIEW_STALE_TEXT); return; }
  if (!requireAvailableStep(findSendStep(businessSlug))) { return; }
  if (typeof isServerMode === "function" && isServerMode() !== ORDER_SEND_SERVER_MODE) { returnToBagForNewReview(); return; }
  var lockResult = beginSendStepByApp(businessSlug);
  if (lockResult.code !== "SUCCESS_STEP_SENDING") { return; } /* already sending or sent: the second tap does nothing */
  var stepElement = sendButton.closest(".send-step");
  sendButton.disabled = true;
  sendButton.setAttribute("aria-busy", "true");
  sendButton.textContent = "Enviando…";
  if (stepElement) { stepElement.classList.add("is-sending"); }
  var feedbackDelayMs = readPrefersReducedMotion() ? 150 : SEND_FEEDBACK_DELAY_MS;
  /* A intenção é reservada já no toque, antes da animação, do login e do resumo. */
  var wentToServer = typeof isServerStore === "function" && isServerStore(businessSlug);
  var reservation = wentToServer ? reserveServerSend(businessSlug) : null;
  var showSendResult = function (sendResult) {
    var isOnScreen = document.body.contains(sendButton);
    /* Com servidor, a tela pode ser redesenhada enquanto o envio viaja: o botão antigo sai, mas a pessoa continua aqui. */
    var isUnavailable = sendResult.code === "ERROR_STEP_UNAVAILABLE";
    var isServerFailure = sendResult.code !== "SUCCESS_SENT_BY_APP" && wentToServer && !isUnavailable;
    if (isServerFailure) {
      /* Se o modo mudou no meio, o botão sumiu: o aviso manda voltar ao servidor, não tocar de novo. */
      ORDER_SEND_NOTICES[businessSlug] = isSendWaitingForServer(businessSlug) ? describeServerSendWaiting(businessSlug) : describeServerSendFailure(sendResult);
    }
    if (sendResult.code === "ERROR_REVIEW_STALE") { returnToBagForNewReview(SEND_REVIEW_STALE_TEXT); return; }
    if (!isOnScreen && window.location.hash === "#/enviar") { renderOrderSendScreen(screenRootElement); }
    if (sendResult.code !== "SUCCESS_SENT_BY_APP") {
      if (isOnScreen) { renderOrderSendScreen(screenRootElement); }
      showToastMessage(isUnavailable ? sendResult.reason + " O pedido não foi enviado. Os itens continuam na sacola."
        : isServerFailure ? ORDER_SEND_NOTICES[businessSlug]
        : sendResult.code === "ERROR_SEND_UNANSWERED" ? describeServerSendWaiting(businessSlug) : "Não deu para enviar pelo app. Tente de novo ou pelo WhatsApp.");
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
  };
  window.setTimeout(function () {
    if (typeof isServerMode === "function" && isServerMode() !== ORDER_SEND_SERVER_MODE) { if (reservation) { closeServerClaim(businessSlug, reservation.token, null); } returnToBagForNewReview(); return; }
    if (wentToServer) { finishSendStepOnServer(businessSlug, reservation).then(showSendResult); return; }
    finishSendStepByApp(businessSlug).then(showSendResult, function () { showSendResult(failSendStep(businessSlug)); });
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
  if (typeof resumeConfirmedSends === "function") { resumeConfirmedSends(); }
  if (typeof loadCartStateFromStorage === "function") { loadCartStateFromStorage(); }
  /* Com um envio no ar, a revisão fica até a resposta. */
  if (!ORDER_SEND_BATCH || ORDER_SEND_BATCH.steps.some(function (sendStep) { return sendStep.status === "sending"; })) { return false; }
  if (isBatchInSyncWithCart(ORDER_SEND_BATCH, CURRENT_CART_STATE)) { return false; }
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
  /* Loja travada nunca é "a próxima": é a primeira que pode ir. */
  progress.nextStep = sendSteps.find(function (sendStep) { return sendStep.status === "pending" && !getSendStepBlockReason(sendStep); }) || null;
  var hasAppOrders = sendSteps.some(function (sendStep) { return sendStep.sentChannel === "app"; });
  var stepsHtml = sendSteps.map(function (sendStep, stepIndex) {
    if (sendStep.status === "sent") { return buildSentStepHtml(sendStep, stepIndex + 1, sendSteps.length); }
    return buildPendingStepHtml(sendStep, stepIndex + 1, sendSteps.length, progress.nextStep === sendStep);
  }).join("");
  /* O resumo separa o que o app pode afirmar (pedido na caixa da loja) do que a pessoa marcou (WhatsApp). */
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
    '<div class="demo-footer-note">' + (isUsingServerOrders() ? "Teste com servidor: o pedido chega no painel da loja, em qualquer aparelho."
      : "Demonstração: o pedido pelo app chega no Painel do dono de cada loja, neste mesmo aparelho. Abra em outra aba para marcar os passos e ver o status mudar aqui.") + "</div>";

  screenRootElement.querySelectorAll("[data-send-release]").forEach(function (releaseButton) {
    releaseButton.addEventListener("click", function () {
      var releasedSlug = releaseButton.getAttribute("data-send-release");
      releaseServerSend(releasedSlug, releaseButton.getAttribute("data-send-key")).then(function (epoch) {
        /* A revisão aberta precisa de uma intenção nova, senão repete a chave presa. */
        var releasedStep = epoch === null ? null : findSendStep(releasedSlug);
        if (releasedStep) { releasedStep.sendIntent = newSendIntent(releasedSlug); releasedStep.reviewEpoch = epoch; }
        ORDER_SEND_NOTICES = {};
        renderOrderSendScreen(screenRootElement);
      }, showSendGateFailure);
    });
  });
  screenRootElement.querySelectorAll("[data-send-cancel]").forEach(function (cancelButton) {
    cancelButton.addEventListener("click", function () {
      cancelFromSendScreen(cancelButton.getAttribute("data-send-cancel")).then(function () { renderOrderSendScreen(screenRootElement); });
    });
  });
  screenRootElement.querySelectorAll("[data-send-app]").forEach(function (sendButton) {
    sendButton.addEventListener("click", function () { handleSendByAppClick(screenRootElement, sendButton); });
  });
  var newOrderLink = document.getElementById("send-new-order-link");
  if (newOrderLink) { newOrderLink.addEventListener("click", resetCheckoutAfterSending); }
  sendSteps.forEach(function (sendStep) {
    if (typeof reapDeadReservations !== "function" || !hasServerReservation(sendStep.businessSlug)) { return; }
    reapDeadReservations(sendStep.businessSlug).then(function (changed) { if (changed && document.body.contains(screenRootElement) && window.location.hash === "#/enviar") { renderOrderSendScreen(screenRootElement); } }, function () { /* fica como está */ });
  });
  watchAppOrdersFromOtherTabs(function () { if (document.body.contains(screenRootElement)) { renderOrderSendScreen(screenRootElement); } });
}
