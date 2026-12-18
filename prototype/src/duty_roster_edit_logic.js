"use strict";
/* Editing the on-duty roster (spec v1.1, 9.1): a roster is shown only when someone named it, named the source and confirmed it.
   Any edit takes the confirmation back, so a half-edited roster never reaches residents. */

var dutyEditDeps = (typeof module !== "undefined" && module.exports) ? require("./pharmacy_duty_logic.js") : {
  parseIsoDateAtNoon: parseIsoDateAtNoon, checkDutyRosterIsUsable: checkDutyRosterIsUsable, findPharmacyOnDutyForDate: findPharmacyOnDutyForDate
};
var DUTY_ROSTER_MAX_PERIODS = 60;

function cleanDutyText(anyText, maxLength) { return String(anyText || "").replace(/\s+/g, " ").trim().slice(0, maxLength); }

function formatTodayIso(nowMs) {
  var today = new Date(nowMs);
  return today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
}

function createEmptyDutyRoster() {
  return { sourceLabel: "", responsibleName: "", updatedAtIso: "", isConfirmed: false, entries: [] };
}

function validateDutyPeriod(periodInput, allowedPharmacySlugs, existingEntries) {
  var period = periodInput || {};
  if (allowedPharmacySlugs.indexOf(period.pharmacySlug) === -1) { return { code: "ERROR_DUTY_PHARMACY_MISSING" }; }
  var startDate = dutyEditDeps.parseIsoDateAtNoon(period.startDate);
  var endDate = dutyEditDeps.parseIsoDateAtNoon(period.endDate);
  if (!startDate || !endDate) { return { code: "ERROR_DUTY_DATE_INVALID" }; }
  if (endDate.getTime() < startDate.getTime()) { return { code: "ERROR_DUTY_END_BEFORE_START" }; }
  var overlaps = existingEntries.some(function (entry) { return !(period.endDate < entry.startDate || period.startDate > entry.endDate); });
  if (overlaps) { return { code: "ERROR_DUTY_PERIOD_OVERLAPS" }; }
  return { code: "SUCCESS_DUTY_PERIOD_VALID", entry: { pharmacySlug: period.pharmacySlug, startDate: period.startDate, endDate: period.endDate } };
}

function addDutyPeriodToRoster(dutyRoster, periodInput, allowedPharmacySlugs) {
  var roster = dutyRoster || createEmptyDutyRoster();
  if (roster.entries.length >= DUTY_ROSTER_MAX_PERIODS) { return { code: "ERROR_DUTY_TOO_MANY_PERIODS", roster: roster }; }
  var validation = validateDutyPeriod(periodInput, allowedPharmacySlugs, roster.entries);
  if (validation.code !== "SUCCESS_DUTY_PERIOD_VALID") { return { code: validation.code, roster: roster }; }
  var entries = roster.entries.concat([validation.entry]).sort(function (first, second) { return first.startDate < second.startDate ? -1 : 1; });
  return { code: "SUCCESS_DUTY_PERIOD_ADDED", roster: Object.assign({}, roster, { entries: entries, isConfirmed: false }) };
}

function removeDutyPeriodFromRoster(dutyRoster, entryIndex) {
  if (!dutyRoster || entryIndex < 0 || entryIndex >= dutyRoster.entries.length) { return { code: "ERROR_DUTY_PERIOD_NOT_FOUND", roster: dutyRoster }; }
  var entries = dutyRoster.entries.filter(function (entry, index) { return index !== entryIndex; });
  return { code: "SUCCESS_DUTY_PERIOD_REMOVED", roster: Object.assign({}, dutyRoster, { entries: entries, isConfirmed: false }) };
}

function updateDutyRosterSource(dutyRoster, sourceInput) {
  var roster = dutyRoster || createEmptyDutyRoster();
  var sourceLabel = cleanDutyText(sourceInput && sourceInput.sourceLabel, 100);
  var responsibleName = cleanDutyText(sourceInput && sourceInput.responsibleName, 60);
  if (sourceLabel.length < 3) { return { code: "ERROR_DUTY_SOURCE_MISSING", roster: roster }; }
  if (responsibleName.length < 3) { return { code: "ERROR_DUTY_RESPONSIBLE_MISSING", roster: roster }; }
  var changed = sourceLabel !== roster.sourceLabel || responsibleName !== roster.responsibleName;
  return { code: "SUCCESS_DUTY_SOURCE_SAVED", roster: Object.assign({}, roster, { sourceLabel: sourceLabel, responsibleName: responsibleName, isConfirmed: changed ? false : roster.isConfirmed }) };
}

/* "Confirmo que conferi com a fonte": stamps today as the update date. Refuses a roster with no source, no name or no period. */
function confirmDutyRoster(dutyRoster, nowMs) {
  var roster = dutyRoster || createEmptyDutyRoster();
  if (roster.sourceLabel === "") { return { code: "ERROR_DUTY_SOURCE_MISSING", roster: roster }; }
  if (roster.responsibleName === "") { return { code: "ERROR_DUTY_RESPONSIBLE_MISSING", roster: roster }; }
  if (roster.entries.length === 0) { return { code: "ERROR_DUTY_NO_PERIODS", roster: roster }; }
  var confirmed = Object.assign({}, roster, { isConfirmed: true, updatedAtIso: formatTodayIso(nowMs) });
  var problem = dutyEditDeps.checkDutyRosterIsUsable(confirmed, new Date(nowMs));
  if (problem !== "") { return { code: problem, roster: roster }; }
  if (dutyEditDeps.findPharmacyOnDutyForDate(confirmed, new Date(nowMs)).code !== "SUCCESS_DUTY_FOUND") { return { code: "ERROR_DUTY_DOES_NOT_COVER_TODAY", roster: roster }; }
  return { code: "SUCCESS_DUTY_ROSTER_CONFIRMED", roster: confirmed };
}

/* Says what residents see right now, in plain words, for the editor's status line. */
function describeDutyRosterStatus(dutyRoster, nowMs) {
  var problem = dutyEditDeps.checkDutyRosterIsUsable(dutyRoster, new Date(nowMs));
  var todayResult = problem === "" ? dutyEditDeps.findPharmacyOnDutyForDate(dutyRoster, new Date(nowMs)) : null;
  if (todayResult && todayResult.code === "ERROR_DUTY_ROSTER_CONFLICT") {
    return { isShown: false, text: "Duas farmácias cobrem o dia de hoje. Corrija os períodos e confirme de novo: o app não escolhe sozinho." };
  }
  if (todayResult && todayResult.code !== "SUCCESS_DUTY_FOUND") {
    return { isShown: false, text: "Nenhum período cobre o dia de hoje. Adicione o período desta semana e confirme de novo." };
  }
  if (problem === "") { return { isShown: true, text: "Confirmada: os moradores veem esta escala." }; }
  var reasons = {
    ERROR_ROSTER_NOT_CONFIRMED: "Falta confirmar. Enquanto não confirmar, os moradores veem “escala não confirmada”, sem chute.",
    ERROR_ROSTER_TOO_OLD: "A confirmação tem mais de 60 dias. Confirme de novo para voltar a valer.",
    ERROR_ROSTER_WITHOUT_SOURCE: "Falta a fonte ou o nome de quem conferiu.",
    ERROR_ROSTER_WITHOUT_UPDATE_DATE: "Falta confirmar para registrar a data.",
    ERROR_INVALID_DUTY_ROSTER: "A escala está vazia ou com datas inválidas."
  };
  return { isShown: false, text: reasons[problem] || "Esta escala não pode ser mostrada." };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { createEmptyDutyRoster, validateDutyPeriod, addDutyPeriodToRoster, removeDutyPeriodFromRoster, updateDutyRosterSource, confirmDutyRoster, describeDutyRosterStatus };
}
