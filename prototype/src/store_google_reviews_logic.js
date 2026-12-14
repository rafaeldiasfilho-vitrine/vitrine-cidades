"use strict";
/* Google reviews of a real shop (RD Engenharia, 14/12: the owner asked to include them). Same rules as the company site:
   the text is shown exactly as it is on Google, with the first name only, from customers only, and the rating is plain
   text (no stars markup, no AggregateRating). The link must go to Google. Pure, no DOM. */

var GOOGLE_REVIEWS_MAX_SHOWN = 5;
var GOOGLE_REVIEW_TEXT_MAX_CHARS = 400;
var GOOGLE_REVIEWS_LINK_PATTERN = /^https:\/\/(www\.google\.com\/maps\/|maps\.app\.goo\.gl\/|share\.google\/|g\.co\/kgs\/)[^\s"'<>]+$/;

function readFirstNameOnly(fullName) {
  var nameText = typeof fullName === "string" ? fullName.trim() : "";
  return nameText.split(/\s+/)[0] || "";
}

/* Returns the rating line, the reviews that are fit to show and the Google link, or a code saying why there is nothing. */
function buildStoreGoogleReviews(business) {
  var googleData = business && business.googleReviews;
  if (!googleData || typeof googleData.ratingText !== "string" || googleData.ratingText.trim() === "") { return { code: "ERROR_NO_GOOGLE_REVIEWS", reviews: [] }; }
  var shownReviews = (Array.isArray(googleData.reviews) ? googleData.reviews : []).filter(function (review) {
    return review && review.isFromCustomer === true && readFirstNameOnly(review.name) !== "" &&
      typeof review.text === "string" && review.text.trim() !== "" && review.text.length <= GOOGLE_REVIEW_TEXT_MAX_CHARS;
  }).slice(0, GOOGLE_REVIEWS_MAX_SHOWN).map(function (review) {
    return { firstName: readFirstNameOnly(review.name), text: review.text.trim(), stars: Number.isInteger(review.stars) && review.stars >= 1 && review.stars <= 5 ? review.stars : 0 };
  });
  return {
    code: "SUCCESS_GOOGLE_REVIEWS_BUILT",
    ratingText: googleData.ratingText.trim(),
    checkedOnText: typeof googleData.checkedOn === "string" ? googleData.checkedOn : "",
    reviews: shownReviews,
    linkUrl: GOOGLE_REVIEWS_LINK_PATTERN.test(googleData.linkUrl || "") ? googleData.linkUrl : ""
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { buildStoreGoogleReviews: buildStoreGoogleReviews, GOOGLE_REVIEWS_MAX_SHOWN: GOOGLE_REVIEWS_MAX_SHOWN };
}
