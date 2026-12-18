"use strict";
/* Turno que cruza a meia-noite (quinta 18h até sexta 02h) com recesso, "fechado hoje" e "hoje só das 10h às 14h".
   Dados fictícios. Instantes em UTC; Ibirá é UTC-3. Sexta 18/12/2026, sábado 19/12/2026. */
const { cityDate } = require("./city_time_helper.js");
const hoursLogic = require("../src/business_hours_logic.js");
Object.assign(global, hoursLogic);
const operating = require("../src/operating_status_logic.js");
const daily = require("../src/owner_daily_logic.js");

const NIGHT = [["18:00", "02:00"]];
const HOURS = { sun: [], mon: [], tue: [], wed: [], thu: NIGHT, fri: NIGHT, sat: [["18:00", "23:00"]] };
const STORE = { businessSlug: "loja-noturna-ficticia", weeklyHours: HOURS };
const at = (day, h, m) => cityDate(2026, 11, day, h, m);
const code = (business, instant) => operating.checkBusinessAcceptsOrderToday(business, instant).code;
const status = (business, instant) => hoursLogic.getBusinessOpenStatus(operating.resolveEffectiveWeeklyHours(business, instant), instant).isOpenNow;

function runScenarios() {
  const recess = operating.applyVacationToBusiness(STORE, "2026-12-18", at(16, 10, 0));
  const closedFri = daily.applyClosedTodayToBusiness(STORE, "2026-12-18", at(18, 0, 30));
  const hoursFri = operating.applyTodayHoursToBusiness(STORE, "10:00", "14:00", at(18, 9, 0));
  const out = { plain: {}, recess: {}, closedFri: {}, hoursFri: {} };
  [[17, 23, 59], [18, 0, 1], [18, 1, 59], [18, 2, 0], [18, 2, 1], [18, 18, 0]].forEach(([d, h, m]) => {
    const key = d + "/" + h + ":" + m;
    out.plain[key] = code(STORE, at(d, h, m));
  });
  [[17, 23, 59], [18, 0, 1], [18, 2, 1], [18, 18, 30], [19, 0, 1], [19, 1, 59], [19, 18, 0]].forEach(([d, h, m]) => {
    const key = d + "/" + h + ":" + m;
    out.recess[key] = code(recess.business, at(d, h, m));
    out.recess["aberto " + key] = status(recess.business, at(d, h, m));
  });
  [[18, 0, 1], [18, 1, 59], [18, 2, 1], [18, 18, 0], [19, 0, 1]].forEach(([d, h, m]) => {
    out.closedFri[d + "/" + h + ":" + m] = code(closedFri.business, at(d, h, m));
    out.closedFri["aberto " + d + "/" + h + ":" + m] = status(closedFri.business, at(d, h, m));
  });
  [[18, 0, 1], [18, 9, 59], [18, 10, 0], [18, 13, 59], [18, 14, 0], [18, 18, 30], [19, 0, 1], [19, 18, 0]].forEach(([d, h, m]) => {
    out.hoursFri[d + "/" + h + ":" + m] = code(hoursFri.business, at(d, h, m));
    out.hoursFri["aberto " + d + "/" + h + ":" + m] = status(hoursFri.business, at(d, h, m));
  });
  return out;
}
module.exports = { runScenarios };
