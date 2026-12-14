"use strict";
/* Bug 13/12 (Rafael, device in English): the owner's time and date boxes showed "06:00 PM" and "mm/dd/yyyy".
   Now they are text fields in the Brazilian format, the same on any device language. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parseBrazilTimeText, parseBrazilDateText, formatIsoDateAsBrazil } = require("../src/brazil_format_logic.js");

const read = (relativePath) => fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");

test("time: what a shop owner types becomes HH:MM, 24 hours", () => {
  [["18:00", "18:00"], ["18h", "18:00"], ["18h30", "18:30"], ["18.30", "18:30"], ["1830", "18:30"], ["8:5", "08:05"], [" 7 ", "07:00"], ["00:00", "00:00"], ["23:59", "23:59"]]
    .forEach(([typed, expected]) => assert.equal(parseBrazilTimeText(typed).timeValue, expected, typed));
  ["6:00 PM", "24:00", "18:60", "abc", "", null, "18:000"].forEach((typed) => assert.equal(parseBrazilTimeText(typed).timeValue, "", String(typed)));
});

test("date: dd/mm/aaaa becomes the ISO date the app keeps, and back", () => {
  assert.equal(parseBrazilDateText("31/12/2026").isoDate, "2026-12-31");
  assert.equal(parseBrazilDateText("5/1/27").isoDate, "2027-01-05");
  assert.equal(parseBrazilDateText("05-01-2027").isoDate, "2027-01-05");
  assert.equal(parseBrazilDateText("").code, "SUCCESS_DATE_EMPTY");
  assert.equal(parseBrazilDateText("12/31/2026").code, "ERROR_DATE_DOES_NOT_EXIST", "American order is refused, not misread");
  assert.equal(parseBrazilDateText("30/02/2027").code, "ERROR_DATE_DOES_NOT_EXIST");
  assert.equal(parseBrazilDateText("2026-12-31").code, "ERROR_DATE_NOT_UNDERSTOOD");
  assert.equal(formatIsoDateAsBrazil("2026-12-31"), "31/12/2026");
  assert.equal(formatIsoDateAsBrazil(""), "");
  assert.equal(formatIsoDateAsBrazil(undefined), "");
});

test("no screen uses the browser's own date or time box (it follows the device language)", () => {
  const sources = fs.readdirSync(path.join(__dirname, "..", "src")).filter((file) => file.endsWith(".js")).map((file) => read("src/" + file)).join("\n");
  assert.doesNotMatch(sources, /type="(date|time|datetime-local|month)"/);
  assert.match(read("src/screen_owner_daily.js"), /parseBrazilTimeText\(screenRootElement\.querySelector\("#operating-open-input"\)\.value\)/);
  assert.match(read("src/screen_owner_daily.js"), /parseBrazilDateText\(screenRootElement\.querySelector\("#operating-vacation-input"\)\.value\)/);
  assert.match(read("src/screen_owner_daily.js"), /formatIsoDateAsBrazil\(business\.vacationUntil/);
  const indexHtml = read("index.html");
  assert.ok(indexHtml.indexOf("src/brazil_format_logic.js") < indexHtml.indexOf("src/screen_owner_daily.js"));
  assert.ok(indexHtml.indexOf("src/brazil_format_logic.js") < indexHtml.indexOf("src/screen_merchant_preview.js"));
});

test("'O que a loja paga' shows the same plan prices as 'Planos', in reais", () => {
  const screen = read("src/screen_what_you_pay.js");
  assert.doesNotMatch(screen, /a definir/);
  assert.match(screen, /MERCHANT_PLAN_MONTHLY_PRICES\[planName\] \* 100/);
  global.MERCHANT_PLAN_LABELS = { free: "Grátis", plus: "Plus", pro: "Pro" };
  global.MERCHANT_PLAN_MONTHLY_PRICES = require("../src/merchant_plan_logic.js").MERCHANT_PLAN_MONTHLY_PRICES || { free: 0, plus: 140, pro: 200 };
  global.formatPriceCentsAsBRL = require("../src/cart_logic.js").formatPriceCentsAsBRL;
  const build = new Function(screen.slice(screen.indexOf("function buildWhatYouPayPriceLine")) + "; return buildWhatYouPayPriceLine;")();
  global.escapeHtmlText = (text) => String(text);
  assert.equal(build().replace(/<[^>]+>/g, "|").replace(/\|+/g, "|"), "|Grátis R$\u00a00,00|Plus R$\u00a0140,00|Pro R$\u00a0200,00|");
});

/* Dona Lurdes 13/12: the iPhone number keyboard has no "/" or ":", so digits alone must work. */
test("digits only, as typed on the iPhone number keyboard", () => {
  assert.equal(parseBrazilTimeText("800").timeValue, "08:00");
  assert.equal(parseBrazilTimeText("0730").timeValue, "07:30");
  assert.equal(parseBrazilDateText("31122026").isoDate, "2026-12-31");
  assert.equal(parseBrazilDateText("311226").isoDate, "2026-12-31");
  assert.equal(parseBrazilDateText("12312026").code, "ERROR_DATE_DOES_NOT_EXIST");
  assert.equal(parseBrazilTimeText("06:00 PM").timeValue, "", "a pasted 12-hour time is refused, not cut to 06:00");
  assert.match(require("../src/brazil_format_logic.js").buildBrazilTimeInputAttributes(), /maxlength="8"/);
});

test("a wrong time says it is the time, on the leftover bag and on 'Seu comércio aqui'", () => {
  assert.match(read("src/screen_owner_daily.js"), /if \(!formOffer\.pickupUntil\) \{ showToastMessage\("Escreva o horário de retirada assim: 18:00\."\)/);
  const preview = read("src/screen_merchant_preview.js");
  assert.match(preview, /Escreva o horário assim: 18:00\./);
  assert.match(preview, /if \(timeResult\.timeValue && shouldShowError\) \{ fieldElement\.value = timeResult\.timeValue; \}/);
});
