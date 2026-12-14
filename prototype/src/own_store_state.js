"use strict";
/* Browser storage for the merchant's own store (this device only). The vitrine shows it through getAllDemoBusinesses(). */

var OWN_STORE_STORAGE_KEY = "vitrine-demo-own-store-v1";

function loadOwnStoreFromStorage() {
  try {
    var storedText = window.localStorage.getItem(OWN_STORE_STORAGE_KEY);
    var parsed = storedText ? JSON.parse(storedText) : null;
    return parsed && Array.isArray(parsed.sections) && typeof parsed.signupId === "string" && parsed.weeklyHours ? parsed : null;
  } catch (storageError) { return null; }
}

function saveOwnStoreToStorage(store) {
  try { window.localStorage.setItem(OWN_STORE_STORAGE_KEY, JSON.stringify(store)); } catch (storageError) { /* private mode: the demo goes on */ }
}

/* The store of the latest approved signup on this device, created on first use. Null when nothing to edit. */
function readOwnStoreForEditing() {
  var signup = findLatestSignupOnDevice(loadStoreSignups());
  if (!signup || signup.statusKey !== "approved") { return { code: "ERROR_SIGNUP_NOT_APPROVED", signup: signup }; }
  var stored = loadOwnStoreFromStorage();
  if (stored && stored.signupId === signup.signupId) { return { code: "SUCCESS_OWN_STORE_READY", store: stored, signup: signup }; }
  var created = createOwnStoreFromSignup(signup);
  if (created.code !== "SUCCESS_OWN_STORE_CREATED") { return { code: created.code, signup: signup }; }
  saveOwnStoreToStorage(created.store);
  return { code: "SUCCESS_OWN_STORE_READY", store: created.store, signup: signup };
}

/* [] or [business]: the store joins the vitrine only when published. */
function listPublishedOwnBusinesses() {
  var stored = loadOwnStoreFromStorage();
  if (!stored) { return []; }
  var signup = findLatestSignupOnDevice(loadStoreSignups());
  return isOwnStorePublished(stored, signup) ? [buildBusinessFromOwnStore(stored)] : [];
}
