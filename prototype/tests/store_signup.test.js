"use strict";
/* Cadastrar minha loja: formulário, fila do gestor e andamento do cadastro (mapa de telas, pacote 1, 14/12). */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const S = require("../src/store_signup_logic.js");
const { DEMO_FOOD_BUSINESSES } = require("../data/demo_food_businesses_data.js");

const NOW = Date.UTC(2026, 11, 14, 15, 0);
const CATEGORY_SLUGS = ["lanchonetes", "sorveterias", "farmacias"];
const CONTEXT = { allowedCategorySlugs: CATEGORY_SLUGS, listedBusinesses: DEMO_FOOD_BUSINESSES };
const GOOD_INPUT = {
  businessName: "Pastelaria da Ana", categorySlug: "lanchonetes", addressLine: "Rua das Flores, 120, Centro", whatsappText: "(17) 99123-4567",
  openDays: ["tue", "mon", "wed"], opensAt: "08:00", closesAt: "18:00", deliveryAvailable: false, pickupAvailable: true,
  ownerName: "Ana Souza", roleText: "Dono(a)", acceptsTerms: true
};
function withChange(change) { return Object.assign({}, GOOD_INPUT, change); }

test("a complete form is valid, the number is normalized and the days keep week order", () => {
  const result = S.validateStoreSignupInput(GOOD_INPUT, CATEGORY_SLUGS, DEMO_FOOD_BUSINESSES);
  assert.equal(result.code, "SUCCESS_SIGNUP_VALID");
  assert.equal(result.signup.whatsappNumber, "5517991234567");
  assert.deepEqual(result.signup.openDays, ["mon", "tue", "wed"]);
});

test("each missing or wrong field gives its own code, in form order", () => {
  const cases = [
    [{ businessName: "A" }, "ERROR_SIGNUP_NAME_MISSING"], [{ categorySlug: "" }, "ERROR_SIGNUP_CATEGORY_MISSING"],
    [{ categorySlug: "inexistente" }, "ERROR_SIGNUP_CATEGORY_MISSING"], [{ addressLine: "Rua" }, "ERROR_SIGNUP_ADDRESS_MISSING"],
    [{ whatsappText: "123" }, "ERROR_SIGNUP_WHATSAPP_INVALID"], [{ openDays: [] }, "ERROR_SIGNUP_NO_OPEN_DAY"], [{ openDays: ["funday"] }, "ERROR_SIGNUP_NO_OPEN_DAY"],
    [{ opensAt: "25:00" }, "ERROR_SIGNUP_HOURS_INVALID"], [{ opensAt: "08:00", closesAt: "08:00" }, "ERROR_SIGNUP_HOURS_INVALID"],
    [{ deliveryAvailable: false, pickupAvailable: false }, "ERROR_SIGNUP_NO_HANDOFF"], [{ ownerName: "" }, "ERROR_SIGNUP_OWNER_MISSING"],
    [{ roleText: "Cliente" }, "ERROR_SIGNUP_ROLE_MISSING"], [{ acceptsTerms: false }, "ERROR_SIGNUP_TERMS_NOT_ACCEPTED"], [{ acceptsTerms: "true" }, "ERROR_SIGNUP_TERMS_NOT_ACCEPTED"]
  ];
  cases.forEach(([change, code]) => assert.equal(S.validateStoreSignupInput(withChange(change), CATEGORY_SLUGS, DEMO_FOOD_BUSINESSES).code, code, JSON.stringify(change)));
  assert.equal(S.validateStoreSignupInput(null, CATEGORY_SLUGS, []).code, "ERROR_SIGNUP_NAME_MISSING");
});

test("a shop that is already in the vitrine is sent to 'assumir perfil', not registered twice", () => {
  const listed = DEMO_FOOD_BUSINESSES[0];
  const result = S.addStoreSignup(S.createEmptyStoreSignups(), withChange({ businessName: listed.businessName.toUpperCase() }), CONTEXT, NOW);
  assert.equal(result.code, "ERROR_SIGNUP_STORE_ALREADY_LISTED");
  assert.equal(result.businessSlug, listed.businessSlug);
  assert.equal(result.signups.signups.length, 0);
});

test("saving keeps the terms moment, starts pending and never publishes anything by itself", () => {
  const saved = S.addStoreSignup(S.createEmptyStoreSignups(), GOOD_INPUT, CONTEXT, NOW);
  assert.equal(saved.code, "SUCCESS_SIGNUP_SAVED");
  assert.equal(saved.signup.statusKey, "pending");
  assert.equal(saved.signup.termsAcceptedAtMs, NOW);
  assert.equal(saved.signup.businessSlug, "pastelaria-da-ana");
  assert.equal(S.findLatestSignupOnDevice(saved.signups).signupId, saved.signup.signupId);
});

test("a second request with the same name cannot jump the queue while the first is pending", () => {
  const first = S.addStoreSignup(S.createEmptyStoreSignups(), GOOD_INPUT, CONTEXT, NOW);
  const second = S.addStoreSignup(first.signups, withChange({ businessName: "pastelaria da ana" }), CONTEXT, NOW + 1000);
  assert.equal(second.code, "ERROR_SIGNUP_ALREADY_PENDING");
  assert.equal(second.signups.signups.length, 1);
});

test("the slug never collides with a listed shop or another request", () => {
  assert.equal(S.buildSignupBusinessSlug("Pastelaria da Ana", []), "pastelaria-da-ana");
  assert.equal(S.buildSignupBusinessSlug("Pastelaria da Ana", ["pastelaria-da-ana"]), "pastelaria-da-ana-2");
  assert.equal(S.buildSignupBusinessSlug("Pastelaria da Ana", ["pastelaria-da-ana", "pastelaria-da-ana-2"]), "pastelaria-da-ana-3");
  assert.equal(S.buildSignupBusinessSlug("¡¡!!", []), "loja");
});

test("only the manager decides, once, and a refusal needs a known reason", () => {
  const saved = S.addStoreSignup(S.createEmptyStoreSignups(), GOOD_INPUT, CONTEXT, NOW);
  const id = saved.signup.signupId;
  assert.equal(S.decideStoreSignup(saved.signups, { signupId: id, statusKey: "maybe", managerName: "Gestor" }, NOW).code, "ERROR_SIGNUP_DECISION_INVALID");
  assert.equal(S.decideStoreSignup(saved.signups, { signupId: id, statusKey: "approved", managerName: " " }, NOW).code, "ERROR_SIGNUP_MANAGER_MISSING");
  assert.equal(S.decideStoreSignup(saved.signups, { signupId: id, statusKey: "rejected", managerName: "Gestor", rejectReasonKey: "" }, NOW).code, "ERROR_SIGNUP_REASON_MISSING");
  assert.equal(S.decideStoreSignup(saved.signups, { signupId: "nope", statusKey: "approved", managerName: "Gestor" }, NOW).code, "ERROR_SIGNUP_NOT_FOUND");
  const rejected = S.decideStoreSignup(saved.signups, { signupId: id, statusKey: "rejected", managerName: "Gestor", rejectReasonKey: "incomplete" }, NOW + 5000);
  assert.equal(rejected.code, "SUCCESS_SIGNUP_DECIDED");
  assert.equal(rejected.signup.statusKey, "rejected");
  assert.match(S.describeSignupRejectReason("incomplete"), /Faltam dados/);
  assert.equal(S.decideStoreSignup(rejected.signups, { signupId: id, statusKey: "approved", managerName: "Gestor" }, NOW + 9000).code, "ERROR_SIGNUP_ALREADY_DECIDED");
});

test("an approved request clears any refusal reason; a refused one can be sent again after the first is decided", () => {
  const saved = S.addStoreSignup(S.createEmptyStoreSignups(), GOOD_INPUT, CONTEXT, NOW);
  const approved = S.decideStoreSignup(saved.signups, { signupId: saved.signup.signupId, statusKey: "approved", managerName: "Gestor", rejectReasonKey: "incomplete" }, NOW + 1);
  assert.equal(approved.signup.rejectReasonKey, "");
  const rejected = S.decideStoreSignup(S.addStoreSignup(S.createEmptyStoreSignups(), GOOD_INPUT, CONTEXT, NOW).signups,
    { signupId: "signup-" + NOW, statusKey: "rejected", managerName: "Gestor", rejectReasonKey: "not_confirmed" }, NOW + 1);
  const again = S.addStoreSignup(rejected.signups, GOOD_INPUT, CONTEXT, NOW + 2000);
  assert.equal(again.code, "SUCCESS_SIGNUP_SAVED");
});

test("requests older than 90 days and broken stored items are dropped", () => {
  const old = Object.assign({}, S.addStoreSignup(S.createEmptyStoreSignups(), GOOD_INPUT, CONTEXT, NOW).signup, { atMs: NOW - 91 * 86400000 });
  const broken = { signupId: "x", atMs: NOW, statusKey: "hacked" };
  const pruned = S.pruneStoreSignups({ signups: [old, broken, null, { atMs: NOW }] }, NOW);
  assert.equal(pruned.signups.length, 0);
  assert.equal(S.pruneStoreSignups("lixo", NOW).signups.length, 0);
});

test("the screens are wired: route, scripts, manager queue, link from the preview, patrol scenarios", () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const router = read("src/app_router.js");
  assert.match(router, /routeName === "cadastrar-loja"[^\n]*renderStoreSignupScreen/);
  assert.match(router, /routeName === "meu-cadastro"[^\n]*renderStoreSignupStatusScreen/);
  const index = read("index.html");
  ["store_signup_logic", "store_signup_state", "screen_store_signup", "screen_store_signup_status", "styles_store_signup"].forEach((name) => assert.ok(index.includes(name), name));
  assert.match(read("src/screen_city_manager.js"), /buildSignupQueueHtml\(loadStoreSignups\(\)\)/);
  assert.match(read("src/screen_merchant_preview.js"), /href="#\/cadastrar-loja"/);
  assert.match(read("src/desktop_layout_logic.js"), /"cadastrar-loja", "meu-cadastro"/);
  const patrol = read("tools/screen_patrol_logic.js");
  ["cadastrar-loja", "meu-cadastro-em-analise", "meu-cadastro-aprovado", "meu-cadastro-recusado", "gestor-com-cadastros"].forEach((id) => assert.ok(patrol.includes(id), id));
});

/* Regressões da revisão da Dona Lurdes (14/12). */
test("regression: after a refusal the merchant can fix and resend, and the manager keeps the refusal record", () => {
  const first = S.addStoreSignup(S.createEmptyStoreSignups(), GOOD_INPUT, CONTEXT, NOW);
  const refused = S.decideStoreSignup(first.signups, { signupId: first.signup.signupId, statusKey: "rejected", managerName: "Gestor", rejectReasonKey: "incomplete" }, NOW + 1);
  const second = S.addStoreSignup(refused.signups, GOOD_INPUT, CONTEXT, NOW + 2000);
  assert.equal(second.code, "SUCCESS_SIGNUP_SAVED");
  assert.equal(second.signups.signups.length, 2, "the refusal stays in the queue");
  assert.equal(second.signups.signups[0].statusKey, "rejected");
  assert.equal(S.findLatestSignupOnDevice(second.signups).statusKey, "pending");
});

test("regression: a refusal for 'already listed' or 'outside the city' does not offer 'corrigir e enviar de novo'", () => {
  assert.equal(S.describeSignupNextStep("incomplete").nextStepKey, "resend");
  assert.equal(S.describeSignupNextStep("not_confirmed").nextStepKey, "resend");
  assert.equal(S.describeSignupNextStep("already_listed").nextStepKey, "claim_profile");
  assert.equal(S.describeSignupNextStep("outside_city").nextStepKey, "none");
});

test("regression: refusal reasons have a short label for the manager's list and a full sentence for the merchant", () => {
  S.STORE_SIGNUP_REJECT_REASONS.forEach((reason) => {
    assert.ok(reason.reasonLabel.length > 0 && reason.reasonLabel.length <= 28, reason.reasonKey);
    assert.ok(reason.reasonText.length > reason.reasonLabel.length);
  });
});

test("regression: the WhatsApp number is shown with area code and dash, never raw", () => {
  assert.equal(S.formatSignupWhatsappNumber("5517991234567"), "(17) 99123-4567");
  assert.equal(S.formatSignupWhatsappNumber("551733221100"), "(17) 3322-1100");
  assert.equal(S.formatSignupWhatsappNumber(""), "");
});

test("regression: the form error is placed at the field, the role is not wrapped in double parentheses, 'Voltar' never clears requests", () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  assert.match(read("src/screen_store_signup.js"), /insertAdjacentElement\("afterend", errorElement\)[\s\S]*scrollIntoView/);
  assert.doesNotMatch(read("src/screen_store_signup_status.js"), /" \(" \+ signup\.roleText/);
  assert.doesNotMatch(read("src/screen_store_signup_status.js"), /#\/gestor<\/a>/);
  assert.doesNotMatch(read("src/store_signup_state.js"), /clearStoreSignups/);
});

test("structured week wins over legacy clocks and rejects overlap",()=>{
 const weeklyHours={mon:[["08:00","12:00"],["14:00","18:00"]],tue:[],wed:[],thu:[],fri:[],sat:[["20:00","03:00"]],sun:[]};
 const validate=()=>S.validateStoreSignupInput(withChange({weeklyHours}),CATEGORY_SLUGS,[]);
 const original=validate().signup;
 assert.deepEqual(original.weeklyHours,weeklyHours);
 weeklyHours.sun.push(["02:59","04:00"]);
 assert.deepEqual(original.weeklyHours.sun,[]);
 assert.equal(validate().code,"ERROR_SIGNUP_HOURS_INVALID");
});
