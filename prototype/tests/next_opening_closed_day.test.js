"use strict";
/* Regressão: loja que só abre às quintas e fechou aquela quinta ("Fechado hoje", recesso curto ou horário do dia que já
   passou) ainda mostra a quinta seguinte no aviso de próxima abertura. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { cityDate } = require("./city_time_helper.js");
Object.assign(global, require("../src/business_hours_logic.js"));
const operating = require("../src/operating_status_logic.js");
const daily = require("../src/owner_daily_logic.js");

const STORE = { businessSlug: "loja-so-quinta-ficticia", weeklyHours: { sun: [], mon: [], tue: [], wed: [], thu: [["18:00", "22:00"]], fri: [], sat: [] } };
const THU_NOON = cityDate(2026, 11, 17, 12, 0);

test("bug closed Thursday on a Thursday-only store lost the next opening notice", () => {
  const closed = daily.applyClosedTodayToBusiness(STORE, "2026-12-17", THU_NOON).business;
  const result = operating.checkBusinessAcceptsOrderToday(closed, THU_NOON);
  assert.equal(result.code, "ERROR_BUSINESS_CLOSED");
  assert.equal(result.nextOpeningLabel, "abre quinta às 18:00");
  assert.equal(result.closedReason, "closed_today");
});

test("bug today-only hours already over on a Thursday-only store lost the next opening notice", () => {
  const special = operating.applyTodayHoursToBusiness(STORE, "10:00", "14:00", THU_NOON).business;
  const result = operating.checkBusinessAcceptsOrderToday(special, cityDate(2026, 11, 17, 15, 0));
  assert.equal(result.code, "ERROR_BUSINESS_CLOSED");
  assert.equal(result.nextOpeningLabel, "abre quinta às 18:00", "o horário normal volta na quinta seguinte");
});

test("without exception the notice for a Thursday-only store is unchanged", () => {
  assert.equal(operating.checkBusinessAcceptsOrderToday(STORE, THU_NOON).nextOpeningLabel, "abre hoje às 18:00");
  assert.equal(operating.checkBusinessAcceptsOrderToday(STORE, cityDate(2026, 11, 17, 23, 0)).nextOpeningLabel, "abre quinta às 18:00");
});
