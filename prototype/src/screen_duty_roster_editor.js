"use strict";
/* #/gestor/plantao: the city manager edits the on-duty roster (source, who checked, periods) and confirms it. */

var DUTY_EDITOR_ERROR_MESSAGES = {
  ERROR_DUTY_SOURCE_MISSING: "Escreva de onde vem a escala, com pelo menos 3 letras (por exemplo, a associação de farmácias).",
  ERROR_DUTY_RESPONSIBLE_MISSING: "Escreva o nome de quem conferiu, com pelo menos 3 letras.",
  ERROR_DUTY_DATES_EMPTY: "Preencha a data de início e a de fim.",
  ERROR_DUTY_DATE_NOT_UNDERSTOOD: "Não entendi a data. Use dia/mês/ano, como 15/12/2026.",
  ERROR_DUTY_DOES_NOT_COVER_TODAY: "Nenhum período cobre o dia de hoje. Adicione o período desta semana antes de confirmar.",
  ERROR_DUTY_PHARMACY_MISSING: "Escolha a farmácia do período.",
  ERROR_DUTY_DATE_INVALID: "Escolha a data de início e a de fim.",
  ERROR_DUTY_END_BEFORE_START: "O fim não pode ser antes do início.",
  ERROR_DUTY_PERIOD_OVERLAPS: "Esse período se cruza com outro já na lista.",
  ERROR_DUTY_TOO_MANY_PERIODS: "A lista chegou ao limite de 60 períodos.",
  ERROR_DUTY_NO_PERIODS: "Adicione pelo menos um período antes de confirmar."
};

function buildDutyEditorPharmacyOptionsHtml() {
  return '<option value="">Escolha...</option>' + DEMO_PHARMACIES.map(function (pharmacy) {
    return '<option value="' + escapeHtmlText(pharmacy.businessSlug) + '">' + escapeHtmlText(pharmacy.businessName) + "</option>";
  }).join("");
}

function formatDutyIsoAsBrazil(isoDate) { return isoDate.split("-").reverse().join("/"); }

function buildDutyEditorHtml(dutyRoster, messageText, isUsingDemoRoster) {
  var status = isUsingDemoRoster ? { isShown: true, text: "O app está usando a escala de teste." } : describeDutyRosterStatus(dutyRoster, Date.now());
  var rows = dutyRoster.entries.map(function (entry, entryIndex) {
    var pharmacy = findDemoBusinessBySlug(entry.pharmacySlug);
    return '<li class="duty-edit-row"><span><strong>' + escapeHtmlText(pharmacy ? pharmacy.businessName : entry.pharmacySlug) + "</strong><br>" +
      '<span class="manager-meta">' + formatDutyIsoAsBrazil(entry.startDate) + " a " + formatDutyIsoAsBrazil(entry.endDate) + "</span></span>" +
      '<button type="button" class="ghost-button duty-edit-remove" data-duty-remove="' + entryIndex + '" aria-label="Tirar o período de ' + escapeHtmlText(pharmacy ? pharmacy.businessName : "") + " de " + formatDutyIsoAsBrazil(entry.startDate) + '">Tirar</button></li>';
  }).join("");
  return '<p class="owner-tiles-note">Os moradores só veem a escala quando ela tem fonte, nome de quem conferiu e confirmação. Mexeu em qualquer coisa, confirme de novo.</p>' +
    '<p class="duty-edit-status ' + (status.isShown ? "duty-edit-status-ok" : "duty-edit-status-off") + '" role="status"><strong>' + (isUsingDemoRoster ? "Escala de teste" : status.isShown ? "Valendo" : "Não está valendo") + ".</strong> " + escapeHtmlText(status.text) + "</p>" +
    (messageText ? '<p class="signup-resend-note" role="status">' + escapeHtmlText(messageText) + "</p>" : "") +
    '<h2 class="section-heading">De onde vem a escala</h2><form id="duty-source-form" novalidate>' +
    '<div class="field-group"><label class="field-label" for="duty-source">Fonte</label><input id="duty-source" class="field-input" maxlength="100" placeholder="Ex.: associação de farmácias de Ibirá" value="' + escapeHtmlText(dutyRoster.sourceLabel) + '"></div>' +
    '<div class="field-group"><label class="field-label" for="duty-responsible">Quem conferiu</label><input id="duty-responsible" class="field-input" maxlength="60" autocomplete="name" value="' + escapeHtmlText(dutyRoster.responsibleName) + '"></div>' +
    '<div class="field-error-text" id="duty-error" role="alert"></div><button type="submit" class="ghost-button">Salvar fonte</button></form>' +
    '<h2 class="section-heading">Períodos de plantão</h2>' +
    (rows ? '<ul class="duty-edit-list">' + rows + "</ul>" : '<div class="empty-state">Nenhum período ainda.</div>') +
    '<form id="duty-period-form" class="duty-edit-form" novalidate><div class="field-group"><label class="field-label" for="duty-pharmacy">Farmácia</label><select id="duty-pharmacy" class="field-select">' + buildDutyEditorPharmacyOptionsHtml() + "</select></div>" +
    '<div class="duty-edit-dates"><div class="field-group"><label class="field-label" for="duty-start">Começa</label><input id="duty-start" class="field-input" ' + buildBrazilDateInputAttributes() + '></div>' +
    '<div class="field-group"><label class="field-label" for="duty-end">Termina</label><input id="duty-end" class="field-input" ' + buildBrazilDateInputAttributes() + '></div></div>' +
    '<div class="field-error-text" id="duty-period-error" role="alert"></div><button type="submit" class="ghost-button">Adicionar período</button></form>' +
    '<div class="duty-edit-form"><div class="field-error-text" id="duty-confirm-error" role="alert"></div><button type="button" class="primary-button" id="duty-confirm">Confirmo que conferi com a fonte</button>' +
    '<button type="button" class="ghost-button" id="duty-reset">Voltar à escala de teste</button></div>' +
    '<div class="demo-footer-note">Demonstração: a escala editada fica só neste aparelho. Na versão de verdade ela chega a todos os moradores da cidade.</div>';
}

function showDutyEditorError(elementId, resultCode) {
  var errorElement = document.getElementById(elementId);
  errorElement.textContent = DUTY_EDITOR_ERROR_MESSAGES[resultCode] || "Não foi possível salvar.";
  errorElement.classList.add("error-visible");
  errorElement.scrollIntoView({ block: "nearest" });
}

function renderDutyRosterEditorScreen(screenRootElement, messageText) {
  var savedRoster = loadSavedDutyRoster();
  var dutyRoster = savedRoster || createEmptyDutyRoster();
  var pharmacySlugs = DEMO_PHARMACIES.map(function (pharmacy) { return pharmacy.businessSlug; });
  function rerender(text) { renderDutyRosterEditorScreen(screenRootElement, text); }
  screenRootElement.innerHTML = '<div class="screen-header"><a class="back-button" href="#/gestor" aria-label="Voltar">←</a><h1 class="screen-title">Escala de plantão</h1></div>' +
    (savedRoster ? "" : '<p class="owner-tiles-note">Hoje o app mostra a escala de teste. Ao salvar a primeira alteração aqui, ela é trocada pela sua (e só vale depois de confirmada).</p>') + buildDutyEditorHtml(dutyRoster, messageText, !savedRoster);
  document.getElementById("duty-source-form").addEventListener("submit", function (submitEvent) {
    submitEvent.preventDefault();
    var result = updateDutyRosterSource(dutyRoster, { sourceLabel: document.getElementById("duty-source").value, responsibleName: document.getElementById("duty-responsible").value });
    if (result.code !== "SUCCESS_DUTY_SOURCE_SAVED") { showDutyEditorError("duty-error", result.code); return; }
    saveDutyRoster(result.roster); rerender("Fonte salva.");
  });
  document.getElementById("duty-period-form").addEventListener("submit", function (submitEvent) {
    submitEvent.preventDefault();
    var startRead = parseBrazilDateText(document.getElementById("duty-start").value);
    var endRead = parseBrazilDateText(document.getElementById("duty-end").value);
    if (startRead.code === "ERROR_DATE_NOT_UNDERSTOOD" || endRead.code === "ERROR_DATE_NOT_UNDERSTOOD") { showDutyEditorError("duty-period-error", "ERROR_DUTY_DATE_NOT_UNDERSTOOD"); return; }
    if (startRead.isoDate === "" || endRead.isoDate === "") { showDutyEditorError("duty-period-error", "ERROR_DUTY_DATES_EMPTY"); return; }
    var result = addDutyPeriodToRoster(dutyRoster, { pharmacySlug: document.getElementById("duty-pharmacy").value, startDate: startRead.isoDate, endDate: endRead.isoDate }, pharmacySlugs);
    if (result.code !== "SUCCESS_DUTY_PERIOD_ADDED") { showDutyEditorError("duty-period-error", result.code); return; }
    saveDutyRoster(result.roster); rerender("Período adicionado. Falta confirmar.");
  });
  screenRootElement.querySelectorAll("[data-duty-remove]").forEach(function (removeButton) {
    removeButton.addEventListener("click", function () {
      var result = removeDutyPeriodFromRoster(dutyRoster, Number(removeButton.getAttribute("data-duty-remove")));
      if (result.code === "SUCCESS_DUTY_PERIOD_REMOVED") { saveDutyRoster(result.roster); rerender("Período tirado. Falta confirmar."); }
    });
  });
  document.getElementById("duty-confirm").addEventListener("click", function () {
    var result = confirmDutyRoster(dutyRoster, Date.now());
    if (result.code !== "SUCCESS_DUTY_ROSTER_CONFIRMED") { showDutyEditorError("duty-confirm-error", result.code); return; }
    saveDutyRoster(result.roster); rerender("Escala confirmada. Os moradores já veem esta escala.");
  });
  var resetButton = document.getElementById("duty-reset");
  resetButton.addEventListener("click", function () {
    if (resetButton.getAttribute("data-armed") !== "yes") { resetButton.setAttribute("data-armed", "yes"); resetButton.textContent = "Tocar de novo: apagar a minha escala"; return; }
    clearSavedDutyRoster(); rerender("Voltou a escala de teste.");
  });
}
