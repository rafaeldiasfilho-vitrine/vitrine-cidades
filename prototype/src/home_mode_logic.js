"use strict";
/* Home "Entrega | Retirada" switch (canvas "versão mais top", 16/12): which shops the home lists for each way of receiving. */

var HOME_RECEIVE_MODES = ["entrega", "retirada"];

function normalizeHomeReceiveMode(modeText) {
  return HOME_RECEIVE_MODES.indexOf(modeText) === -1 ? "entrega" : modeText;
}

/* Only a shop that says "no" to that way leaves the list: services and shops with no answer stay. */
function filterBusinessesByReceiveMode(businesses, modeText) {
  var receiveMode = normalizeHomeReceiveMode(modeText);
  return businesses.filter(function (business) {
    if (receiveMode === "entrega") { return business.deliveryAvailable !== false; }
    return business.pickupAvailable !== false;
  });
}

function buildBusinessInitials(businessName) {
  var nameWords = String(businessName || "").split(/\s+/).filter(function (word) { return word.length > 2; });
  if (nameWords.length === 0) { return "?"; }
  return (nameWords[0][0] + (nameWords.length > 1 ? nameWords[nameWords.length - 1][0] : "")).toUpperCase();
}

if (typeof module !== "undefined") {
  module.exports = { normalizeHomeReceiveMode: normalizeHomeReceiveMode, filterBusinessesByReceiveMode: filterBusinessesByReceiveMode, buildBusinessInitials: buildBusinessInitials };
}
