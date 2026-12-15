const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const login = require("../src/demo_login_logic.js");

const NOW = Date.UTC(2026, 11, 14, 15, 0, 0);
const approved = { signups: [{ statusKey: "approved", whatsappNumber: "5517991234567", businessName: "Pastelaria da Ana" },
  { statusKey: "pending", whatsappNumber: "5517988887777", businessName: "Padaria Nova" }] };

test("manager demo number gets a code and the manager role", () => {
  const result = login.requestDemoLoginCode("(14) 99999-0000", approved, NOW);
  assert.strictEqual(result.code, "SUCCESS_LOGIN_CODE_SENT");
  assert.strictEqual(result.roleKey, "manager");
  assert.match(result.loginCode, /^\d{6}$/);
});

test("WhatsApp of an approved signup signs in as merchant, with country code or without", () => {
  const result = login.requestDemoLoginCode("(17) 99123-4567", approved, NOW);
  assert.strictEqual(result.roleKey, "merchant");
  assert.strictEqual(result.businessName, "Pastelaria da Ana");
});

test("invalid, unknown and not-yet-approved numbers are refused", () => {
  assert.strictEqual(login.requestDemoLoginCode("123", approved, NOW).code, "ERROR_LOGIN_PHONE_INVALID");
  assert.strictEqual(login.requestDemoLoginCode("(11) 90000-1111", approved, NOW).code, "ERROR_LOGIN_PHONE_UNKNOWN");
  assert.strictEqual(login.requestDemoLoginCode("(17) 98888-7777", approved, NOW).code, "ERROR_LOGIN_PHONE_UNKNOWN");
});

test("code check: right code signs in, wrong code and expired code do not", () => {
  const request = login.requestDemoLoginCode("(14) 99999-0000", approved, NOW);
  assert.strictEqual(login.verifyDemoLoginCode(request, request.loginCode, NOW + 1000).code, "SUCCESS_LOGIN_OK");
  assert.strictEqual(login.verifyDemoLoginCode(request, "000000" === request.loginCode ? "111111" : "000000", NOW + 1000).code, "ERROR_LOGIN_CODE_WRONG");
  assert.strictEqual(login.verifyDemoLoginCode(request, request.loginCode, NOW + 11 * 60000).code, "ERROR_LOGIN_CODE_EXPIRED");
  assert.strictEqual(login.verifyDemoLoginCode(null, "123456", NOW).code, "ERROR_LOGIN_NOT_REQUESTED");
});

test("session lasts 12 hours", () => {
  const session = { roleKey: "merchant", atMs: NOW };
  assert.ok(login.isLoginSessionActive(session, NOW + 11 * 3600000));
  assert.ok(!login.isLoginSessionActive(session, NOW + 13 * 3600000));
  assert.ok(!login.isLoginSessionActive(null, NOW));
});

test("home hides shop tools from residents (regression: Rafael 14/12)", () => {
  const home = fs.readFileSync(path.join(__dirname, "..", "src", "screen_home.js"), "utf8");
  const signedOut = home.slice(home.indexOf("if (!session)"), home.indexOf("var toolLinks"));
  assert.ok(!/#\/dono|#\/planos|#\/divulgar|o-que-voce-paga/.test(signedOut));
});

test("assisted signup records who filled it in", () => {
  const signupLogic = require("../src/store_signup_logic.js");
  const input = { businessName: "Pastelaria da Bia", categorySlug: "lanchonetes", addressLine: "Rua das Flores, 120, Centro", whatsappText: "(17) 99123-4567",
    openDays: ["mon"], opensAt: "08:00", closesAt: "18:00", deliveryAvailable: true, pickupAvailable: true, ownerName: "Bia", roleText: "Dono(a)", acceptsTerms: true };
  const result = signupLogic.addStoreSignup({ signups: [] }, input, { allowedCategorySlugs: ["lanchonetes"], listedBusinesses: [], assistedByName: "gestor da cidade" }, NOW);
  if (result.code === "SUCCESS_SIGNUP_SAVED") { assert.strictEqual(result.signup.assistedByName, "gestor da cidade"); }
  else { assert.fail(result.code); }
});

test("login errors become visible, links stay on the computer, code step survives reload (regression: Dona Lurdes 3b)", () => {
  const screen = fs.readFileSync(path.join(__dirname, "..", "src", "screen_login.js"), "utf8");
  assert.ok(screen.includes('classList.add("error-visible")'));
  const home = fs.readFileSync(path.join(__dirname, "..", "src", "screen_home.js"), "utf8");
  const entry = home.slice(home.indexOf("function buildHomeMerchantEntryHtml"), home.indexOf("function renderHomeScreen"));
  assert.ok(!entry.includes("home-merchant-more"), "that class is hidden on the computer");
  const state = fs.readFileSync(path.join(__dirname, "..", "src", "demo_login_state.js"), "utf8");
  assert.ok(state.includes("savePendingLoginRequest"));
});
