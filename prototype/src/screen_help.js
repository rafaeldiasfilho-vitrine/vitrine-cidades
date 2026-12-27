"use strict";
/* #/ajuda: "Como funciona", in questions and answers (data/help_topics_data.js). */

/* Fora da apresentação não há cadastro, entrada de lojista nem avisos; no modo real o "é só demonstração" deixa de valer. */
function listHelpTopicsForProfile() {
  var profile = typeof readAppProfile === "function" ? readAppProfile() : "presentation";
  if (profile === "presentation") { return HELP_TOPICS; }
  return HELP_TOPICS.filter(function (topic) {
    return !topic.presentationOnly && topic.audienceKey !== "owner" && !(profile === "server" && topic.audienceKey === "demo");
  });
}

function buildHelpTopicsHtml() {
  var topics = listHelpTopicsForProfile();
  return Object.keys(HELP_AUDIENCE_TITLES).map(function (audienceKey) {
    var items = topics.filter(function (topic) { return topic.audienceKey === audienceKey; }).map(function (topic) {
      return '<details class="help-topic"><summary class="help-topic-question">' + escapeHtmlText(topic.question) + '</summary><div class="help-topic-answer">' +
        (typeof readAppProfile === "function" && readAppProfile() === "server" && topic.serverAnswerParagraphs || topic.answerParagraphs).map(function (paragraph) { return "<p>" + escapeHtmlText(paragraph) + "</p>"; }).join("") + "</div></details>";
    }).join("");
    if (!items) { return ""; }
    return '<h2 class="section-heading">' + escapeHtmlText(HELP_AUDIENCE_TITLES[audienceKey]) + '</h2><div class="help-topic-group">' + items + "</div>";
  }).join("");
}

function renderHelpScreen(screenRootElement) {
  screenRootElement.innerHTML = '<div class="screen-header"><a class="back-button" href="#/" aria-label="Voltar">←</a><h1 class="screen-title">Como funciona</h1></div>' +
    '<p class="muted-text" style="margin:0 16px 14px">Respostas curtas para as dúvidas mais comuns.</p>' + buildHelpTopicsHtml() +
    '<p class="home-session-links home-resident-links"><a href="#/privacidade">Privacidade e meus dados</a>' + (typeof areDemoToolsAllowed === "function" && !areDemoToolsAllowed() ? "" : '<a href="#/entrar">Entrar</a>') + "</p>" +
    '<div class="demo-footer-note">Demonstração com comércios, preços e telefones fictícios, menos os da RD Engenharia, que é real.</div>';
}
