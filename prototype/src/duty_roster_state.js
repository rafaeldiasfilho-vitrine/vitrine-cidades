"use strict";
/* Browser storage for duty_roster_edit_logic.js. The roster the city manager saved on this device replaces the demo roster. */

var DUTY_ROSTER_STORAGE_KEY = "vitrine-demo-duty-roster-v1";

function loadSavedDutyRoster() {
  try {
    var saved = JSON.parse(window.localStorage.getItem(DUTY_ROSTER_STORAGE_KEY) || "null");
    return saved && Array.isArray(saved.entries) ? saved : null;
  } catch (storageError) { return null; }
}

function saveDutyRoster(dutyRoster) {
  try { window.localStorage.setItem(DUTY_ROSTER_STORAGE_KEY, JSON.stringify(dutyRoster)); } catch (storageError) { /* private mode: the demo goes on */ }
}

function clearSavedDutyRoster() {
  try { window.localStorage.removeItem(DUTY_ROSTER_STORAGE_KEY); } catch (storageError) { /* nothing to remove */ }
}

/* The roster every screen uses: the saved one when it exists (even if not confirmed, so nobody sees a guess), else the demo roster. */
function getActiveDutyRoster() {
  return loadSavedDutyRoster() || DEMO_PHARMACY_DUTY_ROSTER;
}
