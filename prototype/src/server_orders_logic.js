"use strict";
/* Pedidos pelo servidor (pure): o que vai para o banco, o que volta, e o texto de cada recusa. */

/* "?servidor=1" liga o modo de teste neste aparelho; "?servidor=0" desliga. Sem isso vale o que estava guardado. */
function resolveServerModeFlag(searchText, storedValue) {
  var match = /[?&]servidor=([01])(?:&|$)/.exec(String(searchText || ""));
  if (match) { return match[1] === "1"; }
  return storedValue === "1";
}

/* appOrder: o pedido montado por buildAppOrderFromStep (textos já limpos); sendStep: traz os preços por adicional. */
function buildServerOrderBody(sendStep, appOrder) {
  return {
    loja: appOrder.businessSlug, modo: appOrder.deliveryMode, nome: appOrder.customerName,
    endereco: appOrder.deliveryAddressLine, referencia: appOrder.deliveryReferenceText, meio: appOrder.paymentMethodName,
    troco_para_centavos: appOrder.changeForCents, quando: appOrder.orderWhenText, observacao: appOrder.orderNoteText,
    total_centavos: appOrder.totalCents,
    itens: sendStep.items.map(function (cartItem, index) {
      return {
        item: cartItem.productSlug, quantidade: cartItem.quantity, preco_centavos: cartItem.unitPriceCents,
        observacao: appOrder.items[index].noteText,
        adicionais: (cartItem.selectedAddons || []).map(function (addon) { return { nome: addon.addonName, preco_centavos: addon.priceCents }; })
      };
    })
  };
}

/* Uma linha do banco (da função pedido_json ou da consulta REST) no formato que as telas já usam. */
function mapServerOrder(row) {
  var store = row.lojas || { slug: row.loja, nome: row.loja_nome };
  var items = (row.pedido_itens || row.itens || []).slice().sort(function (a, b) { return a.linha - b.linha; });
  var history = (row.pedido_historico || row.historico || []).map(function (entry) { return { status: entry.estado, atMs: Date.parse(entry.em) }; })
    .sort(function (a, b) { return a.atMs - b.atMs; });
  return {
    serverId: row.id, orderCode: row.codigo, businessSlug: store.slug, businessName: store.nome, customerName: row.cliente_nome,
    deliveryMode: row.modo, deliveryAddressLine: row.endereco, deliveryReferenceText: row.referencia,
    paymentMethodName: row.meio_pagamento, orderWhenText: row.quando, orderNoteText: row.observacao,
    changeForCents: row.troco_para_centavos, itemsTotalCents: row.total_itens_centavos, totalCents: row.total_centavos,
    isFeeToAgree: row.modo === "delivery" && row.taxa_entrega_centavos === null,
    status: row.estado, statusHistory: history, cancelReasonText: row.motivo_cancelamento,
    placedAtMs: Date.parse(row.criado_em), updatedAtMs: Date.parse(row.atualizado_em),
    items: items.map(function (item) {
      var addonNames = item.adicionais || [];
      return {
        productSlug: item.item_slug, productName: item.nome, quantity: item.quantidade, unitPriceCents: item.preco_unitario_centavos,
        addonNames: addonNames, noteText: item.observacao, totalCents: item.total_centavos,
        detailText: [addonNames.length ? "com " + addonNames.join(", ") : "", item.observacao ? "obs: " + item.observacao : ""].filter(Boolean).join(" · ")
      };
    })
  };
}

/* O que fazer com um envio dado o que ficou sem resposta nesta loja. */
function planServerSend(entry, hash, lines) {
  if (!entry || !entry.uncertain) { return "new"; }
  /* Mesmo texto com outras linhas da sacola é outro pedido: resolve o anterior antes. */
  /* Pendência antiga, sem linhas: não se sabe o que foi, então também não se repete com as linhas de agora. */
  var isSameBag = JSON.stringify(entry.lines) === JSON.stringify(lines);
  return entry.hash === hash && isSameBag ? "reuse" : "abandon-first";
}

/* Frase para cada envio que não terminou em pedido novo. Sem certeza, nunca convida a mandar por outro caminho. */
function describeServerSendFailure(result) {
  if (result.code === "ERROR_SEND_UNCERTAIN") { return "Sem resposta: não sabemos se o pedido chegou. Toque de novo para conferir; se já chegou, não duplica."; }
  if (result.code === "ERROR_PREVIOUS_ORDER_SAVED" && result.bagUntouched) { return "Seu pedido anterior, " + result.appOrder.orderCode + ", já tinha chegado à loja. A sacola não foi mexida: confira em Meus pedidos e tire o que já foi. Depois toque em “Já conferi a sacola”."; }
  if (result.code === "ERROR_BAG_NOT_UPDATED") { return "Seu pedido anterior já chegou à loja, mas não deu para atualizar a sacola neste aparelho. Recarregue a página antes de enviar de novo."; }
  if (result.code === "ERROR_PREVIOUS_ORDER_SAVED") { return "Seu pedido anterior, " + result.appOrder.orderCode + ", já tinha chegado à loja. Confira em Meus pedidos antes de mandar este."; }
  if (result.code === "ERROR_SEND_UNCONFIRMABLE") { return "Não dá para conferir o envio anterior neste aparelho. Antes de pedir de novo, confirme com a loja se ele chegou."; }
  if (result.code === "ERROR_SEND_CANCELLED") { return "Este envio foi cancelado antes de sair: nada chegou à loja."; }
  if (result.code === "ERROR_SEND_BUSY") { return "Há outro envio desta loja no ar. Espere a resposta antes de enviar de novo."; }
  if (result.code === "ERROR_REVIEW_STALE") { return "Este pedido já foi enviado ou mudou em outra aba. Revise a sacola antes de enviar."; }
  if (result.response) { return describeServerRefusal(result.response); }
  return "Não deu para enviar pelo app. Confira a internet e tente de novo.";
}

var SERVER_PROBLEM_TEXTS = {
  LOJA_FECHADA: "a loja está fechada agora", MODO_INDISPONIVEL: "a loja não faz entrega ou retirada desse jeito",
  MEIO_NAO_ACEITO: "a loja não aceita essa forma de pagamento", ITEM_INDISPONIVEL: "um item saiu do cardápio",
  ACABOU: "um item acabou", ADICIONAL_INDISPONIVEL: "um adicional saiu do cardápio", PRECO_MUDOU: "um preço mudou",
  TOTAL_DIFERENTE: "o total mudou", TROCO_INVALIDO: "o troco não confere"
};

function describeServerRefusal(response) {
  if (response && response.erro === "REVISAR") {
    var texts = (response.problemas || []).map(function (problem) { return SERVER_PROBLEM_TEXTS[problem.codigo] || "algo mudou"; })
      .filter(function (text, index, all) { return all.indexOf(text) === index; });
    return "O pedido não foi: " + (texts.join(", ") || "algo mudou") + ". Confira a sacola.";
  }
  if (response && response.erro === "MUITAS_TENTATIVAS") { return "Muitas tentativas em pouco tempo. Espere um pouco e tente de novo."; }
  if (response && response.erro === "MUITOS_PEDIDOS") { return "Muitos pedidos em pouco tempo. Espere um pouco e tente de novo."; }
  return "Não deu para enviar pelo app. Tente de novo ou pelo WhatsApp.";
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { resolveServerModeFlag: resolveServerModeFlag, buildServerOrderBody: buildServerOrderBody,
    mapServerOrder: mapServerOrder, describeServerRefusal: describeServerRefusal,
    planServerSend: planServerSend, describeServerSendFailure: describeServerSendFailure };
}
