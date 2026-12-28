"use strict";
/* Operação do dia vinda do servidor (estado_da_loja). Pure: no DOM, no network, no storage.
   In server mode the marks saved on this device never count; a failed read is never "open" nor "available". */

var STORE_OPERATION_LOCAL_MARKS = ["closedTodayOn", "todayHoursOn", "vacationUntil", "overnightSpillEndedOn", "yesterdayTurnOverride", "weeklyHoursBeforeClosedToday"];
var STORE_OPERATION_WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function shiftStoreIsoDate(isoText, days) {
  return new Date(Date.parse(isoText + "T12:00:00Z") + days * 86400000).toISOString().slice(0, 10);
}

function isStoreIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) { return false; }
  var time = Date.parse(value + "T12:00:00Z");
  return !isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function isStoreTurnList(turns) {
  var clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  return Array.isArray(turns) && turns.length >= 1 && turns.length <= 3 && turns.every(function (turn) {
    return Array.isArray(turn) && turn.length === 2 && clock.test(turn[0]) && clock.test(turn[1]) && turn[0] !== turn[1];
  });
}

function hasUniqueRows(rows, key, isValidRow) {
  var seen = {};
  return Array.isArray(rows) && rows.every(function (row) {
    if (!row || !isValidRow(row) || seen[row[key]]) { return false; }
    seen[row[key]] = true;
    return true;
  });
}

/* A answer is only usable if it is about the asked store and every field has the shape the database writes. */
function isStoreOperationBody(body, slug) {
  if (!body || body.loja !== slug || typeof body.aberta !== "boolean" || !isStoreIsoDate(body.hoje)) { return false; }
  if (!Number.isInteger(body.segundos_ate_virar) || body.segundos_ate_virar < 0 || body.segundos_ate_virar > 90000) { return false; }
  var optionalDates = [body.recesso_ate, body.fechada_hoje_em].every(function (value) { return value === null || isStoreIsoDate(value); });
  return optionalDates && hasUniqueRows(body.excecoes, "dia", function (row) {
    var turnsMatch = row.tipo === "horario" ? isStoreTurnList(row.turnos) : row.turnos === null;
    return isStoreIsoDate(row.dia) && ["fechado", "horario", "normal"].indexOf(row.tipo) !== -1 && turnsMatch && Number.isInteger(row.versao) && row.versao >= 1;
  }) && hasUniqueRows(body.itens, "item", function (row) {
    return typeof row.id === "string" && row.id !== "" && typeof row.item === "string" && row.item !== "" &&
      typeof row.acabou === "boolean" && Number.isInteger(row.versao) && row.versao >= 0;
  });
}

/* The answer of estado_da_loja for one store, or why there is none. Anything unexpected is "nao_conferido". */
function readStoreOperationState(response, slug) {
  var body = response && response.body;
  if (body && body.erro === "LOJA_NAO_ENCONTRADA") { return { status: "sem_loja" }; }
  if (!response || response.ok !== true || !isStoreOperationBody(body, slug)) {
    return { status: "nao_conferido" };
  }
  return { status: "conferido", state: body };
}

/* How long an answer may still be trusted, counted from the moment it was asked for. Only durations are used:
   the date of this device never enters, so a wrong device clock cannot keep yesterday alive. */
function measureStoreOperationLife(body, maxAgeMs) {
  return Math.min(maxAgeMs, body.segundos_ate_virar * 1000);
}

function isStoreOperationExpired(stamp, nowMono, nowWall) {
  if (!stamp) { return false; }
  /* The monotonic clock may stop while the phone sleeps and the wall clock may be changed: the larger wins. */
  return Math.max(nowMono - stamp.mono, nowWall - stamp.wall) >= stamp.lifeMs;
}

/* The same business with only the server's marks, in the shape operating_status_logic already reads.
   weeklyHours must be the real weekly schedule (the one without any mark of this device). */
function applyServerStateToBusiness(business, state) {
  if (!business || !business.weeklyHours) { return business; }
  var weekly = business.weeklyHoursBeforeClosedToday || business.weeklyHours;
  var result = Object.assign({}, business);
  STORE_OPERATION_LOCAL_MARKS.forEach(function (key) { delete result[key]; });
  result.weeklyHours = weekly;
  var today = state.hoje;
  var yesterday = shiftStoreIsoDate(today, -1);
  if (state.recesso_ate) { result.vacationUntil = state.recesso_ate; }
  if (state.fechada_hoje_em === yesterday) { result.overnightSpillEndedOn = yesterday; }
  state.excecoes.forEach(function (exception) {
    if (exception.tipo === "normal") { return; }
    if (exception.dia === yesterday) {
      if (exception.tipo === "fechado") { result.overnightSpillEndedOn = yesterday; }
      if (exception.tipo === "horario") { result.yesterdayTurnOverride = { isoDate: yesterday, turns: exception.turnos }; }
    }
    if (exception.dia === today) {
      if (exception.tipo === "fechado") { result.closedTodayOn = today; }
      if (exception.tipo === "horario") {
        var hours = Object.assign({}, weekly);
        hours[STORE_OPERATION_WEEKDAYS[new Date(today + "T12:00:00Z").getUTCDay()]] = exception.turnos;
        result.weeklyHoursBeforeClosedToday = weekly;
        result.weeklyHours = hours;
        result.todayHoursOn = today;
      }
    }
  });
  if (state.fechada_hoje_em === today) { delete result.todayHoursOn; result.closedTodayOn = today; }
  return result;
}

/* What a panel control may show. "saving" and "unknown" never show the wanted value as done,
   and nothing is ever sent again without a new tap. */
function reduceStoreWrite(view, event) {
  if (event.type === "read_ok") { return { phase: "ready", current: event.current, note: view.note === "unknown" ? "conferido" : "" }; }
  if (event.type === "read_failed" || event.type === "offline") { return { phase: "stale", current: view.current, note: view.phase === "saving" || view.phase === "unknown" ? "unknown" : "" }; }
  if (event.type === "no_access") { return { phase: "no_access", current: null, note: "" }; }
  if (event.type === "tap") {
    if (view.phase !== "ready") { return view; }
    return { phase: "saving", current: view.current, note: "", request: event.request, attempt: event.attempt };
  }
  if (view.phase !== "saving" || view.attempt !== event.attempt) { return view; } /* resposta de outra tentativa */
  if (event.type === "no_answer") { return { phase: "unknown", current: view.current, note: "unknown" }; }
  if (event.type === "answer") {
    var body = event.body || {};
    if (body.ok === true) { return { phase: "ready", current: body, note: "salvo" }; }
    if (body.erro === "CONFLITO") { return { phase: "ready", current: body, note: "mudou_em_outro_lugar" }; }
    if (body.erro === "SEM_SESSAO" || body.erro === "LOJA_NAO_ENCONTRADA" || body.erro === "ITEM_NAO_ENCONTRADO") { return { phase: "no_access", current: null, note: "" }; }
    return { phase: "stale", current: view.current, note: body.erro === "DIA_MUDOU" ? "dia_mudou" : "recusado" };
  }
  return view;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { measureStoreOperationLife: measureStoreOperationLife, isStoreOperationExpired: isStoreOperationExpired, readStoreOperationState: readStoreOperationState, applyServerStateToBusiness: applyServerStateToBusiness, reduceStoreWrite: reduceStoreWrite };
}
