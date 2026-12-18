"use strict";
/* Scenarios for the owner's marks and recess on the city's calendar. Pure data out, so the test can run the same
   scenarios under several machine time zones and compare. All instants are UTC; Ibirá is UTC-3. */
const { cityDate } = require("./city_time_helper.js");
const hoursLogic = require("../src/business_hours_logic.js");
Object.assign(global, hoursLogic); /* the browser shares these as globals */
const operating = require("../src/operating_status_logic.js");
const daily = require("../src/owner_daily_logic.js");

/* Thursday 2026-12-17 is the last day of the recess; 22:30 there is 2026-12-18T01:30Z (already Friday in UTC). */
const THU_2230 = new Date("2026-12-18T01:30:00Z");
const THU_2300 = new Date("2026-12-18T02:00:00Z");
const THU_2359 = new Date("2026-12-18T02:59:00Z");
const FRI_0000 = new Date("2026-12-18T03:00:00Z");
const FRI_0005 = new Date("2026-12-18T03:05:00Z");
const FRI_1000 = new Date("2026-12-18T13:00:00Z");
const NEXT_THU_2230 = new Date("2026-12-25T01:30:00Z");
const HOURS = { sun: [], mon: [["08:00", "20:00"]], tue: [["08:00", "20:00"]], wed: [["08:00", "20:00"]], thu: [["10:00", "23:30"]],
  fri: [["00:00", "23:59"]], sat: [["08:00", "20:00"]] };
const STORE = { businessSlug: "loja-ficticia", weeklyHours: HOURS };
const accepts = (business, instant) => operating.checkBusinessAcceptsOrderToday(business, instant);
const stateKind = (business, confirmation, instant) => operating.resolveOperatingState(business,
  hoursLogic.getBusinessOpenStatus(operating.resolveEffectiveWeeklyHours(business, instant), instant), confirmation, instant).stateKind;

function runScenarios() {
  /* Recess marked on Tuesday 2026-12-15 (city day), until 17/12. */
  const recess = operating.applyVacationToBusiness(STORE, "2026-12-17", cityDate(2026, 11, 15, 10, 0));
  const closedToday = daily.applyClosedTodayToBusiness(STORE, "2026-12-17", THU_2230);
  const hoursToday = operating.applyTodayHoursToBusiness(STORE, "10:00", "14:00", cityDate(2026, 11, 17, 9, 0));
  const confirmation = operating.buildOperatingConfirmation(STORE, THU_2230, THU_2230.getTime());
  return {
    recess: {
      markedOk: recess.code,
      thu2230: accepts(recess.business, THU_2230),
      thu2359: accepts(recess.business, THU_2359).code,
      fri0000: accepts(recess.business, FRI_0000).code,
      fri0005: accepts(recess.business, FRI_0005).code,
      fri1000: accepts(recess.business, FRI_1000).code,
      nextThuSameCopy: accepts(recess.business, NEXT_THU_2230).code, /* the copy made on another day must not count */
      stateThu2359: stateKind(recess.business, null, THU_2359),
      stateFri0000: stateKind(recess.business, null, FRI_0000),
      effectiveHoursAfter: operating.resolveEffectiveWeeklyHours(recess.business, FRI_1000).thu.length
    },
    closedToday: {
      markedOk: closedToday.code,
      thu2230: accepts(closedToday.business, THU_2230),
      fri0005: accepts(closedToday.business, FRI_0005).code,
      nextThuSameCopy: accepts(closedToday.business, NEXT_THU_2230).code,
      stateThu2359: stateKind(closedToday.business, null, THU_2359),
      stateFri0000: stateKind(closedToday.business, null, FRI_0000)
    },
    hoursToday: {
      markedOk: hoursToday.code, markedOn: hoursToday.business.todayHoursOn,
      thu1500: accepts(hoursToday.business, cityDate(2026, 11, 17, 15, 0)).code, /* after the owner's 14:00 */
      nextThuSameCopy: accepts(hoursToday.business, NEXT_THU_2230).code
    },
    confirmed: {
      code: confirmation.code, isoDate: confirmation.confirmation.isoDate,
      stateThu2300: stateKind(STORE, confirmation.confirmation, THU_2300),
      stateFri0000: stateKind(STORE, confirmation.confirmation, FRI_0000),
      noticeClock: operating.resolveOperatingState(STORE, hoursLogic.getBusinessOpenStatus(HOURS, THU_2300), confirmation.confirmation, THU_2300).noticeText
    },
    dayStamp: { thu2359: daily.formatLocalIsoDate(THU_2359), fri0000: daily.formatLocalIsoDate(FRI_0000) }
  };
}

module.exports = { runScenarios };
