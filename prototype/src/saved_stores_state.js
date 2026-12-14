"use strict";
/* Browser storage for saved_stores_logic.js (this device only). */

var SAVED_STORES_STORAGE_KEY = "vitrine-demo-saved-stores-v1";

function loadSavedStores() {
  try {
    var storedText = window.localStorage.getItem(SAVED_STORES_STORAGE_KEY);
    return cleanSavedSlugs(storedText ? JSON.parse(storedText) : []);
  } catch (storageError) { return []; }
}

function saveSavedStores(slugs) {
  try { window.localStorage.setItem(SAVED_STORES_STORAGE_KEY, JSON.stringify(slugs)); } catch (storageError) { /* private mode: the demo goes on */ }
}

function toggleSavedStoreOnDevice(businessSlug) {
  var result = toggleSavedStore(loadSavedStores(), businessSlug);
  if (result.code === "SUCCESS_STORE_SAVED" || result.code === "SUCCESS_STORE_UNSAVED") { saveSavedStores(result.slugs); }
  return result;
}
