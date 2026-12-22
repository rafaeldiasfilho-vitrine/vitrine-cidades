"use strict";
/* Coming back to the search results (Dot 22/12): Voltar returns to the same spot and to the result that was opened.
   The mark lives in that history entry's own state, so a NEW search with the same words starts at the top; the
   result is found by its link, not by its place in the list. Pure: the screen reads and writes history.state. */

function normalizeSearchReturnQuery(queryText) {
  return typeof queryText === "string" ? queryText.trim().toLowerCase() : "";
}

function buildSearchReturnMark(queryText, scrollTopPx, resultHref) {
  var normalizedQuery = normalizeSearchReturnQuery(queryText);
  if (normalizedQuery === "" || !Number.isFinite(scrollTopPx) || typeof resultHref !== "string" || resultHref === "") {
    return { code: "ERROR_INVALID_MARK", mark: null };
  }
  return { code: "SUCCESS_MARK_BUILT", mark: { queryText: normalizedQuery, scrollTopPx: Math.max(0, Math.round(scrollTopPx)), resultHref: resultHref } };
}

/* Restores only a mark for this same search whose result is still in the list. */
function planSearchReturn(savedMark, queryText, resultHrefs) {
  if (!savedMark || typeof savedMark !== "object" || savedMark.queryText !== normalizeSearchReturnQuery(queryText) ||
      !Number.isFinite(savedMark.scrollTopPx) || !Array.isArray(resultHrefs) || resultHrefs.indexOf(savedMark.resultHref) === -1) {
    return { code: "ERROR_NO_MATCHING_MARK" };
  }
  return { code: "SUCCESS_RETURN_PLANNED", scrollTopPx: savedMark.scrollTopPx, resultHref: savedMark.resultHref };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { buildSearchReturnMark: buildSearchReturnMark, planSearchReturn: planSearchReturn };
}
