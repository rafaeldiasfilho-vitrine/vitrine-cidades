"use strict";
/* Coming back to the search results (Dot 22/12): the person returns to the same spot and to the result they opened,
   not to the top with focus lost. Pure: the screen saves the mark in sessionStorage and asks here what to restore. */

function normalizeSearchReturnQuery(queryText) {
  return typeof queryText === "string" ? queryText.trim().toLowerCase() : "";
}

function buildSearchReturnMark(queryText, scrollTopPx, resultIndex) {
  var normalizedQuery = normalizeSearchReturnQuery(queryText);
  if (normalizedQuery === "" || !Number.isFinite(scrollTopPx) || !Number.isInteger(resultIndex) || resultIndex < 0) {
    return { code: "ERROR_INVALID_MARK", mark: null };
  }
  return { code: "SUCCESS_MARK_BUILT", mark: { queryText: normalizedQuery, scrollTopPx: Math.max(0, Math.round(scrollTopPx)), resultIndex: resultIndex } };
}

/* Only a mark left for this same search is used; any other search starts at the top. */
function planSearchReturn(savedMark, queryText) {
  if (!savedMark || typeof savedMark !== "object" || savedMark.queryText !== normalizeSearchReturnQuery(queryText) ||
      !Number.isFinite(savedMark.scrollTopPx) || !Number.isInteger(savedMark.resultIndex)) {
    return { code: "ERROR_NO_MATCHING_MARK" };
  }
  return { code: "SUCCESS_RETURN_PLANNED", scrollTopPx: savedMark.scrollTopPx, resultIndex: savedMark.resultIndex };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { buildSearchReturnMark: buildSearchReturnMark, planSearchReturn: planSearchReturn };
}
