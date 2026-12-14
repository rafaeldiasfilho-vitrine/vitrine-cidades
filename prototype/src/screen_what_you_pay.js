"use strict";
/* "O que a loja paga" (#/o-que-voce-paga): verifiable rules in place of the worn-out "taxa zero" slogan
   (research of 07/12). Prices come from the plans (Plus R$ 140, Pro R$ 200); the rules are what the product promises. */

function renderWhatYouPayScreen(screenRootElement) {
  screenRootElement.innerHTML = '<div class="screen-header"><a class="back-button" href="#/" aria-label="Voltar">←</a>' +
    '<h1 class="screen-title">O que a loja paga</h1></div>' +
    '<p class="what-you-pay-lead">Um valor fixo por mês e mais nada. Nenhum centavo sai das suas vendas.</p>' +
    /* 13/12 (Rafael): the same prices as "Planos" (MERCHANT_PLAN_MONTHLY_PRICES, set 10/12), no longer "still open". */
    '<div class="what-you-pay-price-box"><span class="what-you-pay-price">' + buildWhatYouPayPriceLine() + "</span>" +
    '<span class="what-you-pay-commission">por mês · 0% sobre pedidos</span></div>' +
    '<h2 class="section-heading">As regras, por escrito</h2>' +
    '<ol class="what-you-pay-rules">' + WHAT_YOU_PAY_RULES.map(function (payRule) {
      return '<li><strong class="what-you-pay-rule-title">' + escapeHtmlText(payRule.ruleTitle) + "</strong>" +
        '<span class="what-you-pay-rule-text">' + escapeHtmlText(payRule.ruleText) + "</span></li>";
    }).join("") + "</ol>" +
    '<h2 class="section-heading">E o cliente?</h2>' +
    '<p class="what-you-pay-lead what-you-pay-customer">O cliente não paga taxa do app. Se a loja promete o mesmo preço do balcão, aparece um selo na página dela.</p>' +
    '<div class="demo-footer-note">Demonstração: preços dos planos de 10/12; podem mudar depois das conversas com comerciantes.</div>';
}

function buildWhatYouPayPriceLine() {
  return ["free", "plus", "pro"].map(function (planName) {
    /* One plan per line; the price never splits from its "R$" (it wrapped as "Plus R$ / 140,00" on a phone). */
    return '<span class="what-you-pay-plan">' + escapeHtmlText(MERCHANT_PLAN_LABELS[planName]) + " " +
      formatPriceCentsAsBRL(MERCHANT_PLAN_MONTHLY_PRICES[planName] * 100).replace(" ", "\u00a0") + "</span>";
  }).join("");
}
