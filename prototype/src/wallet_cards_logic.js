"use strict";
/* Cartões na wallet (#/cartoes): demonstração de como cinco cartões do Vitrine apareceriam na Apple Wallet e na
   Google Wallet. Só desenho: nada é emitido, o QR é de exemplo e os dados são inventados. Lógica pura, sem DOM;
   a data vem por parâmetro. */

var WALLET_STYLE_NAMES = ["apple", "google"];
var WALLET_STAMPS_TOTAL = 10;

function buildStampList(doneCount, totalCount) {
  var total = Math.max(1, Math.floor(Number(totalCount) || WALLET_STAMPS_TOTAL));
  var done = Math.min(total, Math.max(0, Math.floor(Number(doneCount) || 0)));
  var stamps = [];
  for (var stampIndex = 0; stampIndex < total; stampIndex += 1) {
    stamps.push({ position: stampIndex + 1, state: stampIndex < done ? "done" : (stampIndex === total - 1 ? "prize" : "empty") });
  }
  return stamps;
}

/* "Válido até" do cupom: o próximo domingo (hoje, se for domingo), no formato dd/mm. */
function buildCouponEndLabel(referenceDate) {
  var date = referenceDate instanceof Date && !isNaN(referenceDate.getTime()) ? new Date(referenceDate.getTime()) : new Date(2026, 11, 18, 12);
  date.setDate(date.getDate() + ((7 - date.getDay()) % 7));
  return String(date.getDate()).padStart(2, "0") + "/" + String(date.getMonth() + 1).padStart(2, "0");
}

function buildWalletCards(referenceDate) {
  var stampsDone = 7;
  return [
    { cardId: "fidelidade", cardNumber: 1, cardTitle: "Cartão fidelidade da loja", cardPurpose: "10 pedidos = 1 grátis. O carimbo entra quando a loja marca o pedido como entregue.",
      colorClass: "wallet-card-green", storeName: "Lanchonete do Trevo", storeSlug: "lanchonete-do-trevo-demo",
      headerLabel: "Carimbos", headerValue: stampsDone + " de " + WALLET_STAMPS_TOTAL, kicker: "Cartão fidelidade", heading: "Faltam " + (WALLET_STAMPS_TOTAL - stampsDone) + " pedidos para o lanche grátis",
      stamps: buildStampList(stampsDone, WALLET_STAMPS_TOTAL), steps: null, perks: null,
      fieldPairs: [{ label: "Falta", value: (WALLET_STAMPS_TOTAL - stampsDone) + " pedidos" }, { label: "Prêmio", value: "1 lanche grátis" }],
      qrText: "VITRINE-DEMO-FIDELIDADE", qrCaption: "Mostre ao pedir",
      notice: { title: "Lanchonete do Trevo", body: "Carimbo novo! Faltam " + (WALLET_STAMPS_TOTAL - stampsDone) + " para o lanche grátis.", when: "agora" } },
    { cardId: "cupom", cardNumber: 2, cardTitle: "Cartão de cupom ou oferta", cardPurpose: "O morador salva o cupom da semana e a wallet avisa na tela de bloqueio quando ele passa perto da loja.",
      colorClass: "wallet-card-red", storeName: "Sushi Hana", storeSlug: "sushi-hana-demo",
      headerLabel: "Válido até", headerValue: buildCouponEndLabel(referenceDate), kicker: "Cupom da semana", heading: "15% OFF no combo para 2",
      stamps: null, steps: null, perks: null,
      fieldPairs: [{ label: "Código", value: "HANA15" }, { label: "Dias", value: "Ter a Dom" }],
      qrText: "VITRINE-DEMO-CUPOM-HANA15", qrCaption: "Mostre no balcão ou digite no pedido",
      notice: { title: "Sushi Hana · a 200 m", body: "Seu cupom de 15% vale hoje. Que tal o combo para 2?", when: "agora · aviso por localização" } },
    { cardId: "favorita", cardNumber: 3, cardTitle: "Cartão da loja favorita", cardPurpose: "Atalho para pedir de novo: horário, WhatsApp e QR do cardápio, sem abrir o app.",
      colorClass: "wallet-card-amber", storeName: "Doces da Dona Cida", storeSlug: "doces-da-dona-cida-demo",
      headerLabel: "Hoje", headerValue: "Aberta até 19h", kicker: "Sua loja favorita", heading: "Doces da Dona Cida",
      stamps: null, steps: null, perks: null,
      fieldPairs: [{ label: "WhatsApp", value: "(17) 90000-0000" }, { label: "Endereço", value: "Rua Exemplo, 123 · Centro" }],
      qrText: "VITRINE-DEMO-LOJA-DONA-CIDA", qrCaption: "Escaneie para ver o cardápio", notice: null },
    { cardId: "pedido", cardNumber: 4, cardTitle: "Cartão de pedido em andamento", cardPurpose: "Atualiza sozinho: em preparo, saiu para entrega, entregue. Bom recurso para o plano Pro.",
      colorClass: "wallet-card-ink", storeName: "Lanchonete do Trevo", storeSlug: "lanchonete-do-trevo-demo",
      headerLabel: "Pedido", headerValue: "#0428", kicker: "Status", heading: "Saiu para entrega", progressPercent: 75,
      stamps: null, perks: null,
      steps: [{ label: "Pedido recebido", state: "done" }, { label: "Em preparo", state: "done" }, { label: "Saiu para entrega", state: "now" }, { label: "Entregue", state: "next" }],
      fieldPairs: [{ label: "Chega em", value: "~15 min" }, { label: "Total", value: "R$ 47,50" }],
      qrText: "", qrCaption: "",
      notice: { title: "Lanchonete do Trevo", body: "Seu pedido #0428 saiu para entrega.", when: "agora" } },
    { cardId: "morador", cardNumber: 5, cardTitle: "Cartão “Morador de Ibirá”", cardPurpose: "Um passe único com as lojas parceiras e seus descontos. Bom para pacote cidade com a associação comercial.",
      colorClass: "wallet-card-ink", storeName: "Vitrine Cidades", storeSlug: "",
      headerLabel: "Membro", headerValue: "Nº 000123", kicker: "Passe do morador", heading: "Morador de Ibirá",
      stamps: null, steps: null,
      perks: [{ label: "Lanchonete do Trevo", value: "5% OFF" }, { label: "Sushi Hana", value: "10% OFF" }, { label: "Doces da Dona Cida", value: "Café grátis" }, { label: "+ 12 lojas parceiras", value: "ver no app" }],
      fieldPairs: [], qrText: "VITRINE-DEMO-MORADOR-000123", qrCaption: "Mostre no caixa das lojas parceiras", notice: null }
  ];
}

function findWalletCard(cardList, cardId) {
  var found = (cardList || []).filter(function (card) { return card.cardId === cardId; })[0];
  return found ? { code: "SUCCESS_WALLET_CARD_FOUND", card: found } : { code: "ERROR_WALLET_CARD_NOT_FOUND" };
}

function normalizeWalletStyle(styleName) {
  return WALLET_STYLE_NAMES.indexOf(styleName) !== -1 ? styleName : "apple";
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { WALLET_STYLE_NAMES: WALLET_STYLE_NAMES, WALLET_STAMPS_TOTAL: WALLET_STAMPS_TOTAL, buildStampList: buildStampList,
    buildCouponEndLabel: buildCouponEndLabel, buildWalletCards: buildWalletCards, findWalletCard: findWalletCard, normalizeWalletStyle: normalizeWalletStyle };
}
