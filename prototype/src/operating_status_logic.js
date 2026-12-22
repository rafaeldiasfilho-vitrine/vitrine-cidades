"use strict";
/* "Horário confiável" (Especificação Mestra v1.1, seção 6, aceita em 09/12): o que a loja mostra sobre estar aberta.
   Cinco estados, e só um toque explícito do dono ("Confirmar funcionamento de hoje") gera "confirmado hoje";
   abrir o painel não confirma nada. Sem confirmação há 7 dias a loja volta a "horário habitual, confirme no WhatsApp".
   Pure, no DOM. Depends on parseClockTimeToMinutes (business_hours_logic.js) when it runs in the browser. */

/* "Today" is the city's day (Ibirá, America/Sao_Paulo), never the visitor's: every mark the owner leaves
   (confirmado hoje, fechado hoje, hours of the day, recess) is stamped and read on that calendar. */
var operatingClockApi = (typeof module !== "undefined" && module.exports) ? require("./city_clock_logic.js") : { getCityClockParts: getCityClockParts };
var operatingHoursApi = (typeof module !== "undefined" && module.exports) ? require("./business_hours_logic.js") :
  { checkBusinessAcceptsOrderNow: checkBusinessAcceptsOrderNow, buildNextOpeningLabel: buildNextOpeningLabel };
var OPERATING_WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

var OPERATING_CONFIRMATION_STALE_DAYS = 7;

function formatOperatingIsoDate(referenceDate) {
  if (!(referenceDate instanceof Date) || isNaN(referenceDate.getTime())) { return ""; }
  var cityParts = operatingClockApi.getCityClockParts(referenceDate);
  return cityParts.year + "-" + String(cityParts.month).padStart(2, "0") + "-" + String(cityParts.day).padStart(2, "0");
}

function readOperatingWeekdayKey(referenceDate) {
  return OPERATING_WEEKDAY_KEYS[operatingClockApi.getCityClockParts(referenceDate).weekday];
}

function isOperatingIsoDate(isoText) {
  return typeof isoText === "string" && /^\d{4}-\d{2}-\d{2}$/.test(isoText) && !isNaN(Date.parse(isoText + "T12:00:00Z"));
}

function countDaysBetweenIsoDates(fromIso, toIso) {
  if (!isOperatingIsoDate(fromIso) || !isOperatingIsoDate(toIso)) { return null; }
  return Math.round((Date.parse(toIso + "T12:00:00Z") - Date.parse(fromIso + "T12:00:00Z")) / 86400000);
}

function formatOperatingClock(timestampMs) {
  var cityParts = operatingClockApi.getCityClockParts(new Date(timestampMs));
  if (!cityParts) { return ""; }
  return String(cityParts.hours).padStart(2, "0") + ":" + String(cityParts.minutes).padStart(2, "0");
}

/* confirmation = { isoDate, atMs } the owner left on the last tap, or null. */
function resolveOperatingState(business, openStatus, confirmation, referenceDate) {
  var todayIso = formatOperatingIsoDate(referenceDate);
  var safeStatus = openStatus || {};
  if (safeStatus.isOnDuty) { return { stateKind: "on_duty", chipText: "de plantão", noticeText: "" }; }
  if (!business || !business.weeklyHours || safeStatus.code === "ERROR_MISSING_WEEKLY_HOURS") {
    return { stateKind: "unavailable", chipText: "sem informação de horário", noticeText: "A loja ainda não informou o horário. Confirme pelo telefone." };
  }
  if (isOperatingIsoDate(business.vacationUntil) && business.vacationUntil >= todayIso) {
    var untilParts = business.vacationUntil.split("-");
    return { stateKind: "closed_exceptional", chipText: "recesso até " + untilParts[2] + "/" + untilParts[1],
      noticeText: "A loja avisou que está em recesso até " + untilParts[2] + "/" + untilParts[1] + ". " };
  }
  if (business.closedTodayOn && business.closedTodayOn === todayIso) {
    return { stateKind: "closed_exceptional", chipText: "fechado hoje", noticeText: "A loja avisou que hoje não abre. " };
  }
  if (!safeStatus.isOpenNow) {
    return { stateKind: "closed_by_hours", chipText: safeStatus.nextOpeningLabel ? "fechado, " + safeStatus.nextOpeningLabel : "fechado", noticeText: "Fechado agora. " };
  }
  if (confirmation && confirmation.isoDate === todayIso) {
    var clockText = Number.isFinite(confirmation.atMs) ? " às " + formatOperatingClock(confirmation.atMs) : "";
    return { stateKind: "confirmed_open", chipText: "aberto · confirmado hoje", noticeText: "A loja confirmou hoje" + clockText + " que está funcionando." };
  }
  var daysSinceConfirmation = confirmation ? countDaysBetweenIsoDates(confirmation.isoDate, todayIso) : null;
  var isStale = daysSinceConfirmation === null || daysSinceConfirmation > OPERATING_CONFIRMATION_STALE_DAYS;
  return { stateKind: "usual_unconfirmed", chipText: "aberto pelo horário",
    noticeText: isStale ? "Horário habitual, sem confirmação recente da loja. Confirme no WhatsApp antes de ir."
      : "Horário habitual: a loja ainda não confirmou que abriu hoje." };
}

function buildOperatingConfirmation(business, referenceDate, nowMs) {
  if (!business || !business.weeklyHours) { return { code: "ERROR_MISSING_BUSINESS" }; }
  var todayIso = formatOperatingIsoDate(referenceDate);
  if (business.closedTodayOn === todayIso || (isOperatingIsoDate(business.vacationUntil) && business.vacationUntil >= todayIso)) {
    return { code: "ERROR_CLOSED_TODAY" };
  }
  var todayTurns = business.weeklyHours[readOperatingWeekdayKey(referenceDate)];
  if (!Array.isArray(todayTurns) || todayTurns.length === 0) { return { code: "ERROR_NO_HOURS_TODAY" }; }
  return { code: "SUCCESS_CONFIRMED", confirmation: { isoDate: todayIso, atMs: nowMs } };
}

/* A copy whose hours for today are the owner's own ("hoje só das 10h às 14h"); the real hours stay in weeklyHoursBeforeClosedToday. */
function applyTodayHoursToBusiness(business, openClock, closeClock, referenceDate) {
  if (!business || !business.weeklyHours) { return { code: "ERROR_MISSING_BUSINESS" }; }
  var openMinutes = parseClockTimeToMinutes(openClock);
  var closeMinutes = parseClockTimeToMinutes(closeClock);
  if (openMinutes === null || closeMinutes === null || openMinutes === undefined || closeMinutes === undefined || isNaN(openMinutes) || isNaN(closeMinutes)) { return { code: "ERROR_INVALID_CLOCK" }; }
  if (openMinutes === closeMinutes) { return { code: "ERROR_EMPTY_TURN" }; }
  var originalHours = business.weeklyHoursBeforeClosedToday || business.weeklyHours;
  var todayHours = Object.assign({}, originalHours);
  todayHours[readOperatingWeekdayKey(referenceDate)] = [[openClock, closeClock]];
  return { code: "SUCCESS_TODAY_HOURS_SET", business: Object.assign({}, business, { weeklyHours: todayHours, weeklyHoursBeforeClosedToday: originalHours, todayHoursOn: formatOperatingIsoDate(referenceDate) }) };
}

/* Recess or vacation: closed today and every day until untilIso (inclusive). The screens read it on each load. */
function applyVacationToBusiness(business, untilIso, referenceDate) {
  if (!business || !business.weeklyHours) { return { code: "ERROR_MISSING_BUSINESS" }; }
  if (!isOperatingIsoDate(untilIso)) { return { code: "ERROR_INVALID_DATE" }; }
  var todayIso = formatOperatingIsoDate(referenceDate);
  if (untilIso < todayIso) { return { code: "ERROR_VACATION_DATE_PAST" }; }
  var originalHours = business.weeklyHoursBeforeClosedToday || business.weeklyHours;
  var todayHours = Object.assign({}, originalHours);
  todayHours[readOperatingWeekdayKey(referenceDate)] = [];
  return { code: "SUCCESS_VACATION_SET", business: Object.assign({}, business, { weeklyHours: todayHours, weeklyHoursBeforeClosedToday: originalHours, vacationUntil: untilIso }) };
}

/* The hours that count right now. The owner's marks are copied into weeklyHours for the day they were made, so a copy
   made on another day must not count: recess blocks every day up to its last day, "fechado hoje" and "hoje só das
   10h às 14h" only on their own day, and after that the real hours (weeklyHoursBeforeClosedToday) are back. */
function describeOperatingException(business, referenceDate) {
  if (!business || !business.weeklyHours || !operatingClockApi.getCityClockParts(referenceDate)) { return null; }
  var todayIso = formatOperatingIsoDate(referenceDate);
  if (isOperatingIsoDate(business.vacationUntil) && business.vacationUntil >= todayIso) { return { kind: "vacation", untilIso: business.vacationUntil }; }
  if (business.closedTodayOn === todayIso) { return { kind: "closed_today" }; }
  if (business.todayHoursOn === todayIso) { return { kind: "hours_today" }; }
  return null;
}

/* A turn that opens one day and closes after midnight ("18:00" to "02:00"): it spills into the next day. */
function isOperatingTurnOvernight(turnPair) {
  if (!Array.isArray(turnPair) || turnPair.length < 2) { return false; }
  var openMinutes = parseClockTimeToMinutes(turnPair[0]);
  var closeMinutes = parseClockTimeToMinutes(turnPair[1]);
  return typeof openMinutes === "number" && typeof closeMinutes === "number" && !isNaN(openMinutes) && !isNaN(closeMinutes) && closeMinutes <= openMinutes;
}

/* What the previous day leaves running after midnight. Its own mark decides: a recess or "fechado hoje" on that day
   leaves nothing, "hoje só das..." leaves only the owner's turn. Today's own mark also ends any spill from yesterday. */
function resolveEffectiveWeeklyHours(business, referenceDate) {
  if (!business || !business.weeklyHours) { return business ? business.weeklyHours : null; }
  var activeException = describeOperatingException(business, referenceDate);
  var originalHours = business.weeklyHoursBeforeClosedToday || business.weeklyHours;
  var todayKey = readOperatingWeekdayKey(referenceDate);
  var yesterdayDate = new Date(referenceDate.getTime() - 86400000);
  var yesterdayKey = readOperatingWeekdayKey(yesterdayDate);
  var yesterdayIso = formatOperatingIsoDate(yesterdayDate);
  var effectiveHours = Object.assign({}, originalHours);
  var yesterdayTurns = Array.isArray(originalHours[yesterdayKey]) ? originalHours[yesterdayKey] : [];
  var yesterdaySpillEnded = false;
  if (isOperatingIsoDate(business.vacationUntil) && business.vacationUntil >= yesterdayIso) { yesterdaySpillEnded = true; }
  if (business.closedTodayOn === yesterdayIso || business.overnightSpillEndedOn === yesterdayIso) { yesterdaySpillEnded = true; }
  if (business.todayHoursOn === yesterdayIso) {
    yesterdayTurns = Array.isArray(business.weeklyHours[yesterdayKey]) ? business.weeklyHours[yesterdayKey] : [];
  }
  if (business.yesterdayTurnOverride && business.yesterdayTurnOverride.isoDate === yesterdayIso && Array.isArray(business.yesterdayTurnOverride.turns)) {
    yesterdayTurns = business.yesterdayTurnOverride.turns; /* the owner's special turn of yesterday, read again after a reload */
  }
  if (activeException) { yesterdaySpillEnded = true; }
  effectiveHours[yesterdayKey] = yesterdaySpillEnded ? yesterdayTurns.filter(function (turnPair) { return !isOperatingTurnOvernight(turnPair); }) : yesterdayTurns;
  if (activeException && (activeException.kind === "vacation" || activeException.kind === "closed_today")) { effectiveHours[todayKey] = []; }
  if (activeException && activeException.kind === "hours_today") { effectiveHours[todayKey] = business.weeklyHours[todayKey]; }
  return effectiveHours;
}

/* The one answer for "can this store take an order now", used by the checkout; the hours part is the shared hours logic. */
function checkBusinessAcceptsOrderToday(business, referenceDate) {
  if (!business || !business.weeklyHours) { return { code: "ERROR_MISSING_WEEKLY_HOURS", nextOpeningLabel: null }; }
  var acceptance = operatingHoursApi.checkBusinessAcceptsOrderNow(resolveEffectiveWeeklyHours(business, referenceDate), referenceDate, business.weeklyHoursBeforeClosedToday || business.weeklyHours);
  var activeException = describeOperatingException(business, referenceDate);
  if (acceptance.code === "ERROR_BUSINESS_CLOSED" && activeException && activeException.kind === "vacation") {
    var untilParts = activeException.untilIso.split("-");
    return { code: "ERROR_BUSINESS_CLOSED", nextOpeningLabel: "recesso até " + untilParts[2] + "/" + untilParts[1], closedReason: "vacation" };
  }
  if (acceptance.code === "ERROR_BUSINESS_CLOSED" && activeException && activeException.kind === "closed_today") {
    return Object.assign({}, acceptance, { closedReason: "closed_today" });
  }
  return acceptance;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { resolveEffectiveWeeklyHours: resolveEffectiveWeeklyHours, checkBusinessAcceptsOrderToday: checkBusinessAcceptsOrderToday,
    describeOperatingException: describeOperatingException, OPERATING_CONFIRMATION_STALE_DAYS: OPERATING_CONFIRMATION_STALE_DAYS, resolveOperatingState: resolveOperatingState,
    buildOperatingConfirmation: buildOperatingConfirmation, applyTodayHoursToBusiness: applyTodayHoursToBusiness,
    applyVacationToBusiness: applyVacationToBusiness, countDaysBetweenIsoDates: countDaysBetweenIsoDates };
}
