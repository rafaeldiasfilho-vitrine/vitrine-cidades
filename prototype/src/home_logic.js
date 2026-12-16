"use strict";
/* Home "versão mais top" (16/12): the store mark shows the shop's initials on its own colour. */

function buildBusinessInitials(businessName) {
  var nameWords = String(businessName || "").split(/\s+/).filter(function (word) { return word.length > 2; });
  if (nameWords.length === 0) { return "?"; }
  return (nameWords[0][0] + (nameWords.length > 1 ? nameWords[nameWords.length - 1][0] : "")).toUpperCase();
}

if (typeof module !== "undefined") {
  module.exports = { buildBusinessInitials: buildBusinessInitials };
}
