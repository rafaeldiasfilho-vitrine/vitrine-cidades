const test = require("node:test");
const assert = require("node:assert");
const edit = require("../src/duty_roster_edit_logic.js");
const duty = require("../src/pharmacy_duty_logic.js");
const { HELP_TOPICS } = require("../data/help_topics_data.js");

const SLUGS = ["farmacia-central-demo", "farmacia-sao-bento-demo"];
const NOW = new Date(2026, 11, 15, 10, 0, 0).getTime();
const period = (slug, start, end) => ({ pharmacySlug: slug, startDate: start, endDate: end });

function buildReadyRoster() {
  let roster = edit.updateDutyRosterSource(edit.createEmptyDutyRoster(), { sourceLabel: "Associação de farmácias de Ibirá", responsibleName: "Maria Souza" }).roster;
  roster = edit.addDutyPeriodToRoster(roster, period(SLUGS[0], "2026-12-14", "2026-12-20"), SLUGS).roster;
  return roster;
}

test("a confirmed roster with source, name and period is shown and finds the pharmacy on duty", () => {
  const confirmed = edit.confirmDutyRoster(buildReadyRoster(), NOW);
  assert.strictEqual(confirmed.code, "SUCCESS_DUTY_ROSTER_CONFIRMED");
  assert.strictEqual(confirmed.roster.updatedAtIso, "2026-12-15");
  assert.strictEqual(duty.findPharmacyOnDutyForDate(confirmed.roster, new Date(NOW)).pharmacySlug, SLUGS[0]);
  assert.ok(edit.describeDutyRosterStatus(confirmed.roster, NOW).isShown);
});

test("an unconfirmed roster is never shown (no guessing)", () => {
  const roster = buildReadyRoster();
  assert.ok(!edit.describeDutyRosterStatus(roster, NOW).isShown);
  assert.strictEqual(duty.findPharmacyOnDutyForDate(roster, new Date(NOW)).code, "ERROR_ROSTER_NOT_CONFIRMED");
});

test("any edit takes the confirmation back", () => {
  const confirmed = edit.confirmDutyRoster(buildReadyRoster(), NOW).roster;
  const added = edit.addDutyPeriodToRoster(confirmed, period(SLUGS[1], "2026-12-21", "2026-12-27"), SLUGS);
  assert.strictEqual(added.roster.isConfirmed, false);
  assert.strictEqual(edit.removeDutyPeriodFromRoster(confirmed, 0).roster.isConfirmed, false);
  assert.strictEqual(edit.updateDutyRosterSource(confirmed, { sourceLabel: "Outra fonte", responsibleName: "Maria Souza" }).roster.isConfirmed, false);
  assert.strictEqual(edit.updateDutyRosterSource(confirmed, { sourceLabel: confirmed.sourceLabel, responsibleName: confirmed.responsibleName }).roster.isConfirmed, true);
});

test("periods: bad pharmacy, bad dates, end before start and overlaps are refused", () => {
  const roster = buildReadyRoster();
  assert.strictEqual(edit.addDutyPeriodToRoster(roster, period("outra", "2026-12-21", "2026-12-27"), SLUGS).code, "ERROR_DUTY_PHARMACY_MISSING");
  assert.strictEqual(edit.addDutyPeriodToRoster(roster, period(SLUGS[1], "", "2026-12-27"), SLUGS).code, "ERROR_DUTY_DATE_INVALID");
  assert.strictEqual(edit.addDutyPeriodToRoster(roster, period(SLUGS[1], "2026-12-27", "2026-12-21"), SLUGS).code, "ERROR_DUTY_END_BEFORE_START");
  assert.strictEqual(edit.addDutyPeriodToRoster(roster, period(SLUGS[1], "2026-12-18", "2026-12-24"), SLUGS).code, "ERROR_DUTY_PERIOD_OVERLAPS");
});

test("confirming needs a source, a name and at least one period", () => {
  assert.strictEqual(edit.confirmDutyRoster(edit.createEmptyDutyRoster(), NOW).code, "ERROR_DUTY_SOURCE_MISSING");
  const noPeriods = edit.updateDutyRosterSource(edit.createEmptyDutyRoster(), { sourceLabel: "Associação", responsibleName: "Maria Souza" }).roster;
  assert.strictEqual(edit.confirmDutyRoster(noPeriods, NOW).code, "ERROR_DUTY_NO_PERIODS");
  assert.strictEqual(edit.updateDutyRosterSource(null, { sourceLabel: "Associação", responsibleName: "" }).code, "ERROR_DUTY_RESPONSIBLE_MISSING");
});

test("help topics cover ordering, payment, duty pharmacy, privacy and signing up, with no promise the app does not keep", () => {
  const text = HELP_TOPICS.map((topic) => topic.question + " " + topic.answerParagraphs.join(" ")).join(" ").toLowerCase();
  ["pedido", "pago", "plantão", "privacidade", "cadastrar"].forEach((word) => assert.ok(text.includes(word), word));
  assert.ok(!/comissão de|taxa de \d|r\$ \d/.test(text));
  assert.ok(text.includes("não cobra comissão"));
});

test("the editor starts from an empty roster, never from a copy of the demo one (regression: demo weeks leaked into the manager's roster)", () => {
  const fs = require("node:fs"); const path = require("node:path");
  const screen = fs.readFileSync(path.join(__dirname, "..", "src", "screen_duty_roster_editor.js"), "utf8");
  assert.ok(screen.includes("savedRoster || createEmptyDutyRoster()"));
});

test("confirming a roster that does not cover today is refused (regression: Dona Lurdes pacote 4)", () => {
  let roster = edit.updateDutyRosterSource(edit.createEmptyDutyRoster(), { sourceLabel: "Associação", responsibleName: "Maria Souza" }).roster;
  roster = edit.addDutyPeriodToRoster(roster, period(SLUGS[0], "2027-01-01", "2027-01-07"), SLUGS).roster;
  assert.strictEqual(edit.confirmDutyRoster(roster, NOW).code, "ERROR_DUTY_DOES_NOT_COVER_TODAY");
});
