"use strict";
/* Browser storage for store_signup_logic.js (this device only, never sent anywhere: the prototype has no server). */

var STORE_SIGNUPS_STORAGE_KEY = "vitrine-demo-store-signups-v1";

function loadStoreSignups() {
  try {
    var storedText = window.localStorage.getItem(STORE_SIGNUPS_STORAGE_KEY);
    return pruneStoreSignups(storedText ? JSON.parse(storedText) : null, Date.now());
  } catch (storageError) { return createEmptyStoreSignups(); }
}

function saveStoreSignups(signups) {
  try { window.localStorage.setItem(STORE_SIGNUPS_STORAGE_KEY, JSON.stringify(signups)); } catch (storageError) { /* private mode: the demo goes on */ }
}

function submitStoreSignup(signupInput, assistedByName) {
  var result = addStoreSignup(loadStoreSignups(), signupInput,
    { allowedCategorySlugs: DEMO_CATEGORIES.map(function (category) { return category.categorySlug; }), listedBusinesses: getAllDemoBusinesses(), assistedByName: assistedByName || "" }, Date.now());
  if (result.code === "SUCCESS_SIGNUP_SAVED") { saveStoreSignups(result.signups); }
  return result;
}

function submitStoreSignupDecision(signupId, statusKey, rejectReasonKey) {
  var result = decideStoreSignup(loadStoreSignups(), { signupId: signupId, statusKey: statusKey, rejectReasonKey: rejectReasonKey, managerName: CITY_MANAGER_DEMO_NAME }, Date.now());
  if (result.code === "SUCCESS_SIGNUP_DECIDED") { saveStoreSignups(result.signups); }
  return result.code;
}
