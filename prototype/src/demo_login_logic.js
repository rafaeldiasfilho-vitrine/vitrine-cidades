"use strict";
/* "Entrar sem senha" for the prototype (no server): the app shows a demonstration code on screen instead of sending an SMS.
   The role comes from the phone number: the city manager's demo number, or the WhatsApp of an approved shop signup. */

var DEMO_MANAGER_LOGIN_PHONE = "14999990000";
var DEMO_LOGIN_CODE_MINUTES = 10;
var DEMO_LOGIN_SESSION_HOURS = 12;

function normalizeLoginPhone(phoneInput) {
  var digits = String(phoneInput || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  return /^\d{10,11}$/.test(digits) ? digits : "";
}

/* Same phone and same day give the same code, so the demo is easy to repeat; it is not a secret (it is on screen). */
function buildDemoLoginCode(phoneDigits, nowMs) {
  var seed = phoneDigits + "|" + new Date(nowMs).toISOString().slice(0, 10);
  var hash = 7;
  for (var index = 0; index < seed.length; index += 1) { hash = (hash * 31 + seed.charCodeAt(index)) % 1000000; }
  return String(hash).padStart(6, "0");
}

function resolveLoginRole(phoneDigits, storedSignups) {
  if (phoneDigits === DEMO_MANAGER_LOGIN_PHONE) { return { roleKey: "manager", businessName: "" }; }
  var approved = ((storedSignups && storedSignups.signups) || []).filter(function (signup) {
    return signup.statusKey === "approved" && normalizeLoginPhone(signup.whatsappNumber) === phoneDigits;
  });
  return approved.length > 0 ? { roleKey: "merchant", businessName: approved[approved.length - 1].businessName } : null;
}

function requestDemoLoginCode(phoneInput, storedSignups, nowMs) {
  var phoneDigits = normalizeLoginPhone(phoneInput);
  if (phoneDigits === "") { return { code: "ERROR_LOGIN_PHONE_INVALID" }; }
  var role = resolveLoginRole(phoneDigits, storedSignups);
  if (!role) { return { code: "ERROR_LOGIN_PHONE_UNKNOWN", phoneDigits: phoneDigits }; }
  return { code: "SUCCESS_LOGIN_CODE_SENT", phoneDigits: phoneDigits, roleKey: role.roleKey, businessName: role.businessName,
    loginCode: buildDemoLoginCode(phoneDigits, nowMs), expiresAtMs: nowMs + DEMO_LOGIN_CODE_MINUTES * 60000 };
}

function verifyDemoLoginCode(pendingLogin, typedCode, nowMs) {
  if (!pendingLogin || pendingLogin.code !== "SUCCESS_LOGIN_CODE_SENT") { return { code: "ERROR_LOGIN_NOT_REQUESTED" }; }
  if (nowMs > pendingLogin.expiresAtMs) { return { code: "ERROR_LOGIN_CODE_EXPIRED" }; }
  if (String(typedCode || "").replace(/\D/g, "") !== pendingLogin.loginCode) { return { code: "ERROR_LOGIN_CODE_WRONG" }; }
  return { code: "SUCCESS_LOGIN_OK", session: { roleKey: pendingLogin.roleKey, phoneDigits: pendingLogin.phoneDigits,
    businessName: pendingLogin.businessName, atMs: nowMs } };
}

function isLoginSessionActive(session, nowMs) {
  return Boolean(session && (session.roleKey === "manager" || session.roleKey === "merchant") && nowMs - session.atMs < DEMO_LOGIN_SESSION_HOURS * 3600000);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { DEMO_MANAGER_LOGIN_PHONE, normalizeLoginPhone, buildDemoLoginCode, resolveLoginRole, requestDemoLoginCode, verifyDemoLoginCode, isLoginSessionActive };
}
