"use strict";
/* Browser storage for demo_login_logic.js (this device only). */

var DEMO_LOGIN_STORAGE_KEY = "vitrine-demo-login-v1";

function loadActiveLoginSession() {
  try {
    var session = JSON.parse(window.localStorage.getItem(DEMO_LOGIN_STORAGE_KEY) || "null");
    return isLoginSessionActive(session, Date.now()) ? session : null;
  } catch (storageError) { return null; }
}

function saveLoginSession(session) {
  try { window.localStorage.setItem(DEMO_LOGIN_STORAGE_KEY, JSON.stringify(session)); } catch (storageError) { /* private mode: the demo goes on */ }
}

function signOutOfDemo() {
  try { window.localStorage.removeItem(DEMO_LOGIN_STORAGE_KEY); } catch (storageError) { /* nothing to remove */ }
}

/* The code step survives a page reload (this tab only). */
var DEMO_LOGIN_PENDING_KEY = "vitrine_demo_login_pending_v1";

function loadPendingLoginRequest() {
  try { return JSON.parse(window.sessionStorage.getItem(DEMO_LOGIN_PENDING_KEY) || "null"); } catch (storageError) { return null; }
}

function savePendingLoginRequest(request) {
  try {
    if (request) { window.sessionStorage.setItem(DEMO_LOGIN_PENDING_KEY, JSON.stringify(request)); } else { window.sessionStorage.removeItem(DEMO_LOGIN_PENDING_KEY); }
  } catch (storageError) { /* private mode: the demo goes on */ }
}
