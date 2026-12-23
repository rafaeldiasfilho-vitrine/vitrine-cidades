"use strict";
/* #/ajuda: "Como funciona", in questions and answers (data/help_topics_data.js). */

function buildHelpTopicsHtml() {
  return Object.keys(HELP_AUDIENCE_TITLES).map(function (audienceKey) {
    var items = HELP_TOPICS.filter(function (topic) { return topic.audienceKey === audienceKey; }).map(function (topic) {
      return '<details class="help-topic"><summary class="help-topic-question">' + escapeHtmlText(topic.question) + '</summary><div class="help-topic-answer">' +
        topic.answerParagraphs.map(function (paragraph) { return "<p>" + escapeHtmlText(paragraph) + "</p>"; }).join("") + "</div></details>";
    }).join("");
    return '<h2 class="section-heading">' + escapeHtmlText(HELP_AUDIENCE_TITLES[audienceKey]) + '</h2><div class="help-topic-group">' + items + "</div>";
  }).join("");
}

function renderHelpScreen(screenRootElement) {
  screenRootElement.innerHTML = '<div class="screen-header"><a class="back-button" href="#/" aria-label="Voltar">←</a><h1 class="screen-title">Como funciona</h1></div>' +
    (PILOT_MODE ? '<p class="muted-text" style="margin:0 16px 14px">O Vitrine mostra as lojas da cidade, o que cada uma informou e como falar com elas. Não faz pedido, não cobra e não reserva. Horário e preço podem mudar: confirme com a loja.</p>'
      : '<p class="muted-text" style="margin:0 16px 14px">Respostas curtas para as dúvidas mais comuns.</p>' + buildHelpTopicsHtml()) +
    '<p class="home-session-links home-resident-links"><a href="#/privacidade">Privacidade e meus dados</a> · <a href="#/entrar">Entrar</a></p>' +
    '<div class="demo-footer-note">Demonstração com comércios, preços e telefones fictícios, exceto a RD Engenharia, que é real.</div>';
}
