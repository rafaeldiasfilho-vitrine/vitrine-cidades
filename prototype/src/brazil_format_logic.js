"use strict";
/* Brazilian date and time in the shop owner's fields, whatever language the phone or computer is set to (Rafael 13/12:
   on a device in English, the browser's own date and time boxes showed "mm/dd/yyyy" and "06:00 PM").
   The fields are plain text: the owner types "18:00", "18h", "1830" or "31/12/2026"; the app keeps "18:00" and "2026-12-31". */

/* "18:00", "18h", "18h30", "18.30", "1830", "800", "8:5" -> "18:00" / "08:00" / "08:05"; anything else is an error
   ("06:00 PM" too: the owner writes the 24-hour time, so a pasted 12-hour time is refused, never cut to the morning). */
function parseBrazilTimeText(timeText) {
  var cleanText = typeof timeText === "string" ? timeText.trim().toLowerCase().replace(/\s+/g, "") : "";
  var match = cleanText.match(/^(\d{1,2})(?:[:h.](\d{1,2})?)?$/) || cleanText.match(/^(\d{1,2})(\d{2})$/);
  if (!match) { return { code: "ERROR_TIME_NOT_UNDERSTOOD", timeValue: "" }; }
  var hours = Number(match[1]);
  var minutes = match[2] === undefined || match[2] === "" ? 0 : Number(match[2]);
  if (hours > 23 || minutes > 59) { return { code: "ERROR_TIME_OUT_OF_RANGE", timeValue: "" }; }
  return { code: "SUCCESS_TIME_PARSED", timeValue: String(hours).padStart(2, "0") + ":" + String(minutes).padStart(2, "0") };
}

/* "31/12/2026", "31/12/26", "31-12-2026", "31.12.2026", "31122026", "311226" -> "2026-12-31"; empty is allowed (no date).
   Digits only matter on the iPhone: its number keyboard has no "/". */
function parseBrazilDateText(dateText) {
  var cleanText = typeof dateText === "string" ? dateText.trim() : "";
  if (cleanText === "") { return { code: "SUCCESS_DATE_EMPTY", isoDate: "" }; }
  var match = cleanText.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/) || cleanText.match(/^(\d{2})(\d{2})(\d{4}|\d{2})$/);
  if (!match) { return { code: "ERROR_DATE_NOT_UNDERSTOOD", isoDate: "" }; }
  var day = Number(match[1]);
  var month = Number(match[2]);
  var year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  var checkDate = new Date(year, month - 1, day);
  if (checkDate.getFullYear() !== year || checkDate.getMonth() !== month - 1 || checkDate.getDate() !== day) {
    return { code: "ERROR_DATE_DOES_NOT_EXIST", isoDate: "" };
  }
  return { code: "SUCCESS_DATE_PARSED", isoDate: year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0") };
}

/* "2026-12-31" -> "31/12/2026" (to show back in the field); anything else -> "". */
function formatIsoDateAsBrazil(isoDate) {
  var match = typeof isoDate === "string" ? isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/) : null;
  return match ? match[3] + "/" + match[2] + "/" + match[1] : "";
}

/* One place for the field attributes, so every time and date box looks and behaves the same. */
function buildBrazilTimeInputAttributes() { return 'type="text" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="18:00"'; }
function buildBrazilDateInputAttributes() { return 'type="text" inputmode="numeric" autocomplete="off" maxlength="10" placeholder="dd/mm/aaaa"'; }

if (typeof module !== "undefined" && module.exports) {
  module.exports = { parseBrazilTimeText: parseBrazilTimeText, parseBrazilDateText: parseBrazilDateText, formatIsoDateAsBrazil: formatIsoDateAsBrazil,
    buildBrazilTimeInputAttributes: buildBrazilTimeInputAttributes, buildBrazilDateInputAttributes: buildBrazilDateInputAttributes };
}
