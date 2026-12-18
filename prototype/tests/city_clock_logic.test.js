"use strict";
/* Horário da cidade e escala de plantão: o mesmo instante dá o mesmo resultado em qualquer fuso do visitante,
   datas que não existem são recusadas e duas escalas no mesmo dia pedem confirmação em vez de escolher uma farmácia. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { getCityClockParts, getCityDateAtNoon } = require("../src/city_clock_logic.js");
const { getBusinessOpenStatus, checkBusinessAcceptsOrderNow, buildTodayHoursLabel } = require("../src/business_hours_logic.js");
const duty = require("../src/pharmacy_duty_logic.js");
const { buildEarliestOrderDateText } = require("../src/checkout_form_logic.js");
Object.assign(global, { parseClockTimeToMinutes: require("../src/business_hours_logic.js").parseClockTimeToMinutes }); /* city_moments_logic reads it as a browser global */
const { pickCurrentMomentSlug } = require("../src/city_moments_logic.js");
const { describeDutyCardError } = require("../src/duty_card_logic.js");
const { describeDutyRosterStatus } = require("../src/duty_roster_edit_logic.js");

/* 2026-12-18T01:30Z is Thursday 2026-12-17, 22:30 in Ibirá (UTC-3). */
const THURSDAY_2230_IN_CITY = new Date("2026-12-18T01:30:00Z");
const ROSTER = {
  sourceLabel: "Fonte fictícia", responsibleName: "Responsável fictício", updatedAtIso: "2026-12-15", isConfirmed: true,
  entries: [
    { pharmacySlug: "teste-17", startDate: "2026-12-17", endDate: "2026-12-17" },
    { pharmacySlug: "teste-18", startDate: "2026-12-18", endDate: "2026-12-18" }
  ]
};

test("city clock: reads the wall clock of Ibirá from an instant, with weekday", () => {
  assert.deepEqual(getCityClockParts(THURSDAY_2230_IN_CITY), { year: 2026, month: 12, day: 17, hours: 22, minutes: 30, weekday: 4 }); // 2026-12-17 is a Thursday
  assert.equal(getCityClockParts(new Date("2026-12-18T02:59:00Z")).day, 17);
  assert.equal(getCityClockParts(new Date("2026-12-18T03:00:00Z")).day, 18);
  assert.equal(getCityClockParts(new Date("2026-12-18T03:00:00Z")).hours, 0);
  assert.equal(getCityClockParts(new Date("nope")), null);
  assert.equal(getCityDateAtNoon(new Date("2026-12-18T01:30:00Z")).getDate(), 17);
});

test("bug visitor time zone changed the hours: store open and order accepted by the city clock", () => {
  assert.equal(getBusinessOpenStatus({ thu: [["18:00", "23:00"]] }, THURSDAY_2230_IN_CITY).isOpenNow, true);
  assert.equal(checkBusinessAcceptsOrderNow({ thu: [["18:00", "23:00"]] }, THURSDAY_2230_IN_CITY).code, "SUCCESS_BUSINESS_ACCEPTS_ORDER");
  assert.equal(checkBusinessAcceptsOrderNow({ fri: [["01:00", "03:00"]] }, THURSDAY_2230_IN_CITY).code, "ERROR_BUSINESS_CLOSED");
  assert.equal(buildTodayHoursLabel({ thu: [["18:00", "23:00"]], fri: [] }, THURSDAY_2230_IN_CITY), "hoje: 18:00 às 23:00");
  assert.equal(getBusinessOpenStatus({ thu: [["18:00", "23:00"]] }, new Date("nope")).code, "ERROR_INVALID_REFERENCE_DATE");
});

test("bug visitor time zone changed the duty pharmacy: the roster follows the city's day, midnight included", () => {
  assert.equal(duty.findPharmacyOnDutyForDate(ROSTER, THURSDAY_2230_IN_CITY).pharmacySlug, "teste-17");
  assert.equal(duty.findPharmacyOnDutyForDate(ROSTER, new Date("2026-12-18T02:59:00Z")).pharmacySlug, "teste-17");
  assert.equal(duty.findPharmacyOnDutyForDate(ROSTER, new Date("2026-12-18T03:00:00Z")).pharmacySlug, "teste-18");
  assert.equal(duty.listUpcomingDutyPeriods(ROSTER, THURSDAY_2230_IN_CITY, 4).periods[0].pharmacySlug, "teste-17");
});

test("bug 30 de fevereiro became 2 de março: dates that do not exist are refused", () => {
  assert.equal(duty.parseIsoDateAtNoon("2027-02-30"), null);
  assert.equal(duty.parseIsoDateAtNoon("2027-02-29"), null);
  assert.equal(duty.parseIsoDateAtNoon("2026-04-31"), null);
  assert.equal(duty.parseIsoDateAtNoon("2026-13-01"), null);
  assert.equal(duty.parseIsoDateAtNoon("2026-1-5"), null);
  assert.ok(duty.parseIsoDateAtNoon("2028-02-29")); // leap year
  const impossible = { ...ROSTER, updatedAtIso: "2027-03-01", entries: [{ pharmacySlug: "x", startDate: "2027-02-30", endDate: "2027-02-30" }] };
  assert.equal(duty.findPharmacyOnDutyForDate(impossible, new Date("2027-03-02T15:00:00Z")).code, "ERROR_INVALID_DUTY_ROSTER");
  assert.equal(duty.findPharmacyOnDutyForDate({ ...ROSTER, updatedAtIso: "2026-02-30" }, THURSDAY_2230_IN_CITY).code, "ERROR_ROSTER_WITHOUT_UPDATE_DATE");
});

test("bug two rosters on the same day: no pharmacy is chosen, the roster asks for confirmation", () => {
  const conflicting = { ...ROSTER, entries: [
    { pharmacySlug: "teste-a", startDate: "2026-12-17", endDate: "2026-12-18" },
    { pharmacySlug: "teste-b", startDate: "2026-12-17", endDate: "2026-12-17" }
  ] };
  const result = duty.findPharmacyOnDutyForDate(conflicting, THURSDAY_2230_IN_CITY);
  assert.equal(result.code, "ERROR_DUTY_ROSTER_CONFLICT");
  assert.equal(result.pharmacySlug, undefined);
  assert.deepEqual(result.conflictingPharmacySlugs.sort(), ["teste-a", "teste-b"]);
  assert.equal(duty.listUpcomingDutyPeriods(conflicting, THURSDAY_2230_IN_CITY, 4).code, "ERROR_DUTY_ROSTER_CONFLICT");
  /* A day covered by only one of them is still answered. */
  assert.equal(duty.findPharmacyOnDutyForDate(conflicting, new Date("2026-12-18T15:00:00Z")).pharmacySlug, "teste-a");
  /* The same pharmacy listed twice is not a conflict. */
  const sameTwice = { ...ROSTER, entries: [
    { pharmacySlug: "teste-a", startDate: "2026-12-17", endDate: "2026-12-17" }, { pharmacySlug: "teste-a", startDate: "2026-12-17", endDate: "2026-12-18" }] };
  assert.equal(duty.findPharmacyOnDutyForDate(sameTwice, THURSDAY_2230_IN_CITY).pharmacySlug, "teste-a");
  assert.match(describeDutyCardError("ERROR_DUTY_ROSTER_CONFLICT"), /precisa de confirmação/);
  assert.match(describeDutyRosterStatus(conflicting, THURSDAY_2230_IN_CITY.getTime()).text, /não escolhe sozinho/);
  assert.equal(describeDutyRosterStatus(conflicting, THURSDAY_2230_IN_CITY.getTime()).isShown, false);
});

test("roster without a source stays blocked, and a roster with the source is not touched by the new rules", () => {
  assert.equal(duty.findPharmacyOnDutyForDate({ ...ROSTER, sourceLabel: "" }, THURSDAY_2230_IN_CITY).code, "ERROR_ROSTER_WITHOUT_SOURCE");
  assert.equal(duty.findPharmacyOnDutyForDate({ ...ROSTER, isConfirmed: false }, THURSDAY_2230_IN_CITY).code, "ERROR_ROSTER_NOT_CONFIRMED");
  assert.equal(duty.findPharmacyOnDutyForDate(ROSTER, new Date("2027-02-20T15:00:00Z")).code, "ERROR_ROSTER_TOO_OLD");
});

test("the city clock also drives the home moment and the earliest order day", () => {
  assert.equal(pickCurrentMomentSlug(new Date("2026-12-07T15:00:00Z")), "almoco"); // 12:00 in the city
  assert.equal(pickCurrentMomentSlug(new Date("2026-12-07T10:00:00Z")), "plantao"); // 07:00 in the city
  /* 2026-12-31 at 22:30 in the city is already 2027-01-01 in UTC: two days of notice end on 2027-01-02, Saturday. */
  assert.equal(buildEarliestOrderDateText([{ orderOnlyMinDays: 2 }], new Date("2027-01-01T01:30:00Z"), null).earliestDateText, "sáb. 02/01");
});

test("bug the answer depended on the visitor: the same instant gives the same result in other time zones", () => {
  const probe = [
    "const h = require('./src/business_hours_logic.js'); const d = require('./src/pharmacy_duty_logic.js');",
    "global.parseClockTimeToMinutes = h.parseClockTimeToMinutes; const m = require('./src/city_moments_logic.js'); const c = require('./src/checkout_form_logic.js');",
    "const r = " + JSON.stringify(ROSTER) + ", at = new Date('2026-12-18T01:30:00Z');",
    "console.log(JSON.stringify([h.getBusinessOpenStatus({ thu: [['18:00','23:00']] }, at), h.buildTodayHoursLabel({ thu: [['18:00','23:00']] }, at),",
    "d.findPharmacyOnDutyForDate(r, at).pharmacySlug, m.pickCurrentMomentSlug(at), c.buildEarliestOrderDateText([{ orderOnlyMinDays: 1 }], at, null)]));"
  ].join("\n");
  const results = ["America/Sao_Paulo", "UTC", "Pacific/Kiritimati", "America/Los_Angeles"].map((zone) => {
    const run = spawnSync(process.execPath, ["-e", probe], { cwd: path.join(__dirname, ".."), env: { ...process.env, TZ: zone }, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    return run.stdout;
  });
  assert.ok(results.every((out) => out === results[0]), results.join("\n"));
  const [status, label, slug] = JSON.parse(results[0]);
  assert.equal(status.isOpenNow, true);
  assert.equal(label, "hoje: 18:00 às 23:00");
  assert.equal(slug, "teste-17");
});

test("wiring: the page loads the city clock before the hours and duty logic that use it", () => {
  const indexHtml = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const order = (name) => indexHtml.indexOf("src/" + name);
  assert.ok(order("city_clock_logic.js") > -1);
  for (const dependent of ["business_hours_logic.js", "pharmacy_duty_logic.js", "checkout_form_logic.js", "city_moments_logic.js"]) {
    assert.ok(order("city_clock_logic.js") < order(dependent), dependent);
  }
});

test("bug demo roster 'updated' date followed the visitor's day: it follows the city's day and loads after the clock", () => {
  const vm = require("node:vm");
  const sandbox = { getCityDateAtNoon };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "data", "demo_city_data.js"), "utf8") + "\nthis.mondayOf = findLatestMondayIso;", sandbox);
  /* Sunday 2026-12-20 at 23:30 in the city is already Monday 2026-12-21 in UTC: the latest Monday is still 2026-12-14. */
  assert.equal(sandbox.mondayOf(new Date("2026-12-21T02:30:00Z")), "2026-12-14");
  assert.equal(sandbox.mondayOf(new Date("2026-12-21T03:00:00Z")), "2026-12-21");
  const indexHtml = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.ok(indexHtml.indexOf("src/city_clock_logic.js") < indexHtml.indexOf("data/demo_city_data.js"));
});
