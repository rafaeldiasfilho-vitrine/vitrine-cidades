"use strict";
/* "Informar erro" do plantão segue a mesma regra das lojas: só a demonstração oferece, e diz que fica no aparelho. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", "src", file), "utf8");
const DUTY_END = new Date(2026, 11, 6);
const PHARMACY = { businessSlug: "farm-a", businessName: "Farmácia A", addressLine: "Rua A, 1", phoneLine: "(17) 0000-0000" };

function dutyCard(demoTools, code) {
  const sandbox = { getActiveDutyRoster: () => ({}), escapeHtmlText: String, areDemoToolsAllowed: () => demoTools,
    findPharmacyOnDutyForDate: () => ({ code, pharmacySlug: "farm-a", periodStartDate: DUTY_END, periodEndDate: DUTY_END }),
    findDemoBusinessBySlug: () => PHARMACY, buildPharmacyCallAction: () => ({ code: "NONE" }), buildDutyEndDayLabel: () => "De plantão",
    describeDutyCardError: (errorCode) => errorCode, describeDutyRosterSource: () => "" };
  vm.runInNewContext(read("screen_pharmacy_duty.js"), sandbox);
  Object.assign(sandbox, { buildDutyShareButtonHtml: () => "", buildGoogleMapsSearchLink: () => "#", formatDateRangeAsPt: () => "" });
  return sandbox.buildDutyTodayCardHtml();
}

test("plantão fechado (padrão) não oferece nem promete o aviso de erro", () => {
  const card = dutyCard(false, "SUCCESS_DUTY_FOUND");
  assert.match(card, /Farmácia A/);
  assert.doesNotMatch(card, /Informar erro|data-report-error-slug/);
});

test("plantão na demonstração mantém o aviso de erro", () => {
  assert.match(dutyCard(true, "SUCCESS_DUTY_FOUND"), /data-report-error-slug="farm-a">A escala está errada\? Informar erro</);
});

test("escala em conflito ou não confirmada não mostra farmácia nem aviso, nos dois perfis", () => {
  for (const demoTools of [true, false]) {
    for (const code of ["ERROR_DUTY_ROSTER_CONFLICT", "ERROR_ROSTER_NOT_CONFIRMED"]) {
      const card = dutyCard(demoTools, code);
      assert.match(card, /Não vamos chutar/);
      assert.doesNotMatch(card, /Farmácia A|Informar erro/);
    }
  }
});

test("a janela do aviso diz que é demonstração e que fica no aparelho", () => {
  const sheet = read("screen_community_reports.js");
  assert.match(sheet, /Demonstração: o aviso fica só neste aparelho e não chega à loja/);
  assert.doesNotMatch(sheet, /vai para a loja conferir|loja vai conferir/);
});
