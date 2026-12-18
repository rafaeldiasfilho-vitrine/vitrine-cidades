"use strict";
/* The city's own clock. Ibirá lives in America/Sao_Paulo (UTC-3, no daylight saving since 2019), and every
   "open now", "on duty today" and "earliest order day" answer must follow that clock, never the visitor's device
   time zone. Pure: the instant always arrives as a parameter. */

var CITY_TIME_ZONE = "America/Sao_Paulo";
var CITY_FALLBACK_OFFSET_MINUTES = -180;

function readCityPartsWithIntl(instant) {
  var formatter = new Intl.DateTimeFormat("en-US", { timeZone: CITY_TIME_ZONE, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  var partValues = {};
  formatter.formatToParts(instant).forEach(function (part) { partValues[part.type] = Number(part.value); });
  if (!Number.isInteger(partValues.year) || !Number.isInteger(partValues.month) || !Number.isInteger(partValues.day) ||
      !Number.isInteger(partValues.hour) || !Number.isInteger(partValues.minute)) { return null; }
  return { year: partValues.year, month: partValues.month, day: partValues.day, hours: partValues.hour % 24, minutes: partValues.minute };
}

/* Browsers without time zone data fall back to the fixed UTC-3 offset, which is exact for the city today. */
function readCityPartsWithOffset(instant) {
  var shifted = new Date(instant.getTime() + CITY_FALLBACK_OFFSET_MINUTES * 60000);
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate(),
    hours: shifted.getUTCHours(), minutes: shifted.getUTCMinutes() };
}

/* { year, month (1-12), day, hours, minutes, weekday (0 = domingo) } on the city's wall clock, or null for a bad date. */
function getCityClockParts(instant) {
  if (!(instant instanceof Date) || isNaN(instant.getTime())) { return null; }
  var cityParts = null;
  try { cityParts = readCityPartsWithIntl(instant); } catch (intlError) { cityParts = null; }
  if (!cityParts) { cityParts = readCityPartsWithOffset(instant); }
  cityParts.weekday = new Date(Date.UTC(cityParts.year, cityParts.month - 1, cityParts.day)).getUTCDay();
  return cityParts;
}

/* The city's calendar day as a Date at local noon (noon never falls in a daylight-saving gap), for date-only math. */
function getCityDateAtNoon(instant) {
  var cityParts = getCityClockParts(instant);
  if (!cityParts) { return null; }
  return new Date(cityParts.year, cityParts.month - 1, cityParts.day, 12, 0, 0);
}

var cityClockApi = { CITY_TIME_ZONE: CITY_TIME_ZONE, getCityClockParts: getCityClockParts, getCityDateAtNoon: getCityDateAtNoon };

if (typeof module !== "undefined" && module.exports) {
  module.exports = cityClockApi;
}
