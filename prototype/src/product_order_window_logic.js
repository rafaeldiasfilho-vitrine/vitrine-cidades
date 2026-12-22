"use strict";
/* A product the shop only takes until a time of day (Dot 22/12: "Marmita do dia, retirar até 11h30" still went into
   the bag at 12h13). product.orderUntil is "HH:MM" on the city's clock, never the visitor's device time zone. The same
   answer guards the menu, the product sheet, the bag and the checkout. Pure: the instant comes in as a parameter. */

var productWindowApi = (typeof module !== "undefined" && module.exports) ? require("./city_clock_logic.js") : { getCityClockParts: getCityClockParts };

function formatOrderUntilLabel(hours, minutes) {
  return hours + "h" + (minutes ? String(minutes).padStart(2, "0") : "");
}

/* SUCCESS_NO_LIMIT, SUCCESS_BEFORE_LIMIT { untilLabel } or ERROR_PAST_LIMIT { untilLabel, reason }. At the limit
   minute itself it is already closed: "retirar até 11h30" leaves no time to make an order placed at 11h30. */
function checkProductOrderWindow(product, referenceDate) {
  if (!product || typeof product.orderUntil !== "string") { return { code: "SUCCESS_NO_LIMIT" }; }
  var limitMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(product.orderUntil);
  var cityParts = productWindowApi.getCityClockParts(referenceDate);
  if (!limitMatch || !cityParts) { return { code: "ERROR_INVALID_INPUT" }; }
  var limitHours = Number(limitMatch[1]);
  var limitMinutes = Number(limitMatch[2]);
  var untilLabel = formatOrderUntilLabel(limitHours, limitMinutes);
  if (cityParts.hours * 60 + cityParts.minutes < limitHours * 60 + limitMinutes) {
    return { code: "SUCCESS_BEFORE_LIMIT", untilLabel: untilLabel };
  }
  return { code: "ERROR_PAST_LIMIT", untilLabel: untilLabel,
    reason: (product.productName || "Este item") + " só é pedido até " + untilLabel + ". Encerrado por hoje; volta amanhã." };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { checkProductOrderWindow: checkProductOrderWindow };
}
