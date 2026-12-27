"use strict";
/* "Cadastrar minha loja" (fluxo que faltava no mapa de telas, 14/12): the merchant sends the shop's basic data, the city
   manager approves or refuses in #/gestor/cadastros, and nothing is published before that. One request per shop name;
   a shop that is already in the vitrine is pointed to "assumir perfil" instead of a second profile. Pure functions. */

var storeSignupDeps = (typeof module !== "undefined" && module.exports) ? {
  normalizeDemoWhatsappNumber: require("./demo_share_logic.js").normalizeDemoWhatsappNumber,
  normalizeSearchText: require("./price_comparison_logic.js").normalizeSearchText
} : { normalizeDemoWhatsappNumber: normalizeDemoWhatsappNumber, normalizeSearchText: normalizeSearchText };

var STORE_SIGNUP_RETENTION_DAYS = 90;
var STORE_SIGNUP_MAX_ITEMS = 60;
var STORE_SIGNUP_ROLE_OPTIONS = ["Dono(a)", "Sócio(a)", "Funcionário(a) autorizado(a)"];
var STORE_SIGNUP_WEEKDAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
var STORE_SIGNUP_STATUSES = {
  pending: "Em análise",
  approved: "Aprovado",
  rejected: "Recusado"
};
/* Reasons the manager can give; the merchant reads exactly this sentence. */
var STORE_SIGNUP_REJECT_REASONS = [
  { reasonKey: "not_confirmed", reasonLabel: "Não confirmado", reasonText: "Não conseguimos confirmar que o comércio existe ou que você tem ligação com ele." },
  { reasonKey: "already_listed", reasonLabel: "Já está na vitrine", reasonText: "Este comércio já está na vitrine. Abra a loja e toque em “É o dono?” para assumir o perfil." },
  { reasonKey: "incomplete", reasonLabel: "Dados faltando ou errados", reasonText: "Faltam dados ou algum dado está errado. Confira e envie de novo." },
  { reasonKey: "outside_city", reasonLabel: "Fora da cidade", reasonText: "O comércio fica fora da cidade atendida por esta vitrine." }
];

function createEmptyStoreSignups() { return { signups: [] }; }

function cleanSignupText(anyText, maxLength) {
  return String(anyText == null ? "" : anyText).replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function pruneStoreSignups(storedSignups, nowMs) {
  var limitMs = nowMs - STORE_SIGNUP_RETENTION_DAYS * 86400000;
  var list = storedSignups && Array.isArray(storedSignups.signups) ? storedSignups.signups : [];
  return { signups: list.filter(function (signup) {
    return signup && typeof signup.signupId === "string" && Number.isFinite(signup.atMs) && signup.atMs >= limitMs &&
      Object.prototype.hasOwnProperty.call(STORE_SIGNUP_STATUSES, signup.statusKey);
  }).slice(-STORE_SIGNUP_MAX_ITEMS) };
}

function isValidSignupClock(clockText) {
  return typeof clockText === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(clockText);
}

/* A shop already in the vitrine with the same name (accents and case ignored). */
function findListedBusinessWithSameName(businessName, listedBusinesses) {
  var wantedName = storeSignupDeps.normalizeSearchText(businessName).replace(/\b(demo|da|do|de|dos|das)\b/g, "").replace(/\s+/g, " ").trim();
  if (wantedName.length < 3) { return null; }
  return (Array.isArray(listedBusinesses) ? listedBusinesses : []).find(function (business) {
    var listedName = storeSignupDeps.normalizeSearchText(business.businessName).replace(/\b(demo|da|do|de|dos|das)\b/g, "").replace(/\s+/g, " ").trim();
    return listedName === wantedName;
  }) || null;
}

/* Checks in the order the form shows the fields, so the first error is the first field to fix. */
function validateStoreSignupInput(signupInput, allowedCategorySlugs, listedBusinesses) {
  var input = signupInput || {};
  var businessName = cleanSignupText(input.businessName, 60);
  if (businessName.length < 3) { return { code: "ERROR_SIGNUP_NAME_MISSING" }; }
  var sameNameBusiness = findListedBusinessWithSameName(businessName, listedBusinesses);
  if (sameNameBusiness) { return { code: "ERROR_SIGNUP_STORE_ALREADY_LISTED", businessSlug: sameNameBusiness.businessSlug, businessName: sameNameBusiness.businessName }; }
  if (!Array.isArray(allowedCategorySlugs) || allowedCategorySlugs.indexOf(input.categorySlug) === -1) { return { code: "ERROR_SIGNUP_CATEGORY_MISSING" }; }
  var addressLine = cleanSignupText(input.addressLine, 100);
  if (addressLine.length < 5) { return { code: "ERROR_SIGNUP_ADDRESS_MISSING" }; }
  var whatsappResult = storeSignupDeps.normalizeDemoWhatsappNumber(String(input.whatsappText || ""));
  if (whatsappResult.code !== "SUCCESS_NUMBER_NORMALIZED") { return { code: "ERROR_SIGNUP_WHATSAPP_INVALID" }; }
  if (input.weeklyHours !== undefined) {
    var checkWeek = typeof module !== "undefined" && module.exports ? require("./own_store_logic.js").validOwnWeek : validOwnWeek;
    if (!input.weeklyHours || !checkWeek(input.weeklyHours)) { return {code:"ERROR_SIGNUP_HOURS_INVALID"}; }
    var activeDays = STORE_SIGNUP_WEEKDAY_KEYS.filter(function (key) { return input.weeklyHours[key].length > 0; });
    if (!activeDays.length) { return {code:"ERROR_SIGNUP_NO_OPEN_DAY"}; }
    var first = input.weeklyHours[activeDays[0]][0];
    input = Object.assign({},input,{openDays:activeDays,opensAt:first[0],closesAt:first[1]});
  }
  var openDays = (Array.isArray(input.openDays) ? input.openDays : []).filter(function (dayKey) { return STORE_SIGNUP_WEEKDAY_KEYS.indexOf(dayKey) !== -1; });
  if (openDays.length === 0) { return { code: "ERROR_SIGNUP_NO_OPEN_DAY" }; }
  if (!isValidSignupClock(input.opensAt) || !isValidSignupClock(input.closesAt) || input.opensAt === input.closesAt) { return { code: "ERROR_SIGNUP_HOURS_INVALID" }; }
  if (!input.deliveryAvailable && !input.pickupAvailable) { return { code: "ERROR_SIGNUP_NO_HANDOFF" }; }
  var ownerName = cleanSignupText(input.ownerName, 80);
  if (ownerName.length < 3) { return { code: "ERROR_SIGNUP_OWNER_MISSING" }; }
  if (STORE_SIGNUP_ROLE_OPTIONS.indexOf(input.roleText) === -1) { return { code: "ERROR_SIGNUP_ROLE_MISSING" }; }
  if (input.acceptsTerms !== true) { return { code: "ERROR_SIGNUP_TERMS_NOT_ACCEPTED" }; }
  var result = { code: "SUCCESS_SIGNUP_VALID", signup: {
    businessName: businessName, categorySlug: input.categorySlug, addressLine: addressLine, whatsappNumber: whatsappResult.whatsappNumber,
    openDays: STORE_SIGNUP_WEEKDAY_KEYS.filter(function (dayKey) { return openDays.indexOf(dayKey) !== -1; }),
    opensAt: input.opensAt, closesAt: input.closesAt, deliveryAvailable: Boolean(input.deliveryAvailable), pickupAvailable: Boolean(input.pickupAvailable),
    ownerName: ownerName, roleText: input.roleText
  } };
  if (input.weeklyHours) { result.signup.weeklyHours = JSON.parse(JSON.stringify(input.weeklyHours)); }
  return result;
}

/* The shop's address in the app: its name in plain letters, plus a number when the name is taken. */
function buildSignupBusinessSlug(businessName, takenSlugs) {
  var baseSlug = storeSignupDeps.normalizeSearchText(businessName).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "loja";
  var taken = Array.isArray(takenSlugs) ? takenSlugs : [];
  var candidateSlug = baseSlug;
  var suffixNumber = 2;
  while (taken.indexOf(candidateSlug) !== -1) { candidateSlug = baseSlug + "-" + suffixNumber; suffixNumber += 1; }
  return candidateSlug;
}

/* One open request per shop name: a second request cannot jump the queue or overwrite the first. */
function addStoreSignup(storedSignups, signupInput, context, nowMs) {
  var safeContext = context || {};
  var validation = validateStoreSignupInput(signupInput, safeContext.allowedCategorySlugs, safeContext.listedBusinesses);
  if (validation.code !== "SUCCESS_SIGNUP_VALID") { return Object.assign({}, validation, { signups: storedSignups }); }
  var signups = pruneStoreSignups(storedSignups, nowMs);
  var wantedName = storeSignupDeps.normalizeSearchText(validation.signup.businessName);
  var alreadyPending = signups.signups.some(function (signup) { return signup.statusKey === "pending" && storeSignupDeps.normalizeSearchText(signup.businessName) === wantedName; });
  if (alreadyPending) { return { code: "ERROR_SIGNUP_ALREADY_PENDING", signups: signups }; }
  var takenSlugs = (safeContext.listedBusinesses || []).map(function (business) { return business.businessSlug; })
    .concat(signups.signups.map(function (signup) { return signup.businessSlug; }));
  var signupRecord = Object.assign({ signupId: "signup-" + nowMs, atMs: nowMs, statusKey: "pending", termsAcceptedAtMs: nowMs,
    businessSlug: buildSignupBusinessSlug(validation.signup.businessName, takenSlugs), decidedByName: "", decidedAtMs: 0, rejectReasonKey: "", assistedByName: cleanSignupText(safeContext.assistedByName, 60) }, validation.signup);
  signups.signups.push(signupRecord);
  return { code: "SUCCESS_SIGNUP_SAVED", signups: signups, signup: signupRecord };
}

function decideStoreSignup(storedSignups, decisionInput, nowMs) {
  var input = decisionInput || {};
  if (input.statusKey !== "approved" && input.statusKey !== "rejected") { return { code: "ERROR_SIGNUP_DECISION_INVALID", signups: storedSignups }; }
  var managerName = cleanSignupText(input.managerName, 60);
  if (managerName === "") { return { code: "ERROR_SIGNUP_MANAGER_MISSING", signups: storedSignups }; }
  var isKnownReason = STORE_SIGNUP_REJECT_REASONS.some(function (reason) { return reason.reasonKey === input.rejectReasonKey; });
  if (input.statusKey === "rejected" && !isKnownReason) { return { code: "ERROR_SIGNUP_REASON_MISSING", signups: storedSignups }; }
  var signups = pruneStoreSignups(storedSignups, nowMs);
  var signup = signups.signups.find(function (candidate) { return candidate.signupId === input.signupId; });
  if (!signup) { return { code: "ERROR_SIGNUP_NOT_FOUND", signups: signups }; }
  if (signup.statusKey !== "pending") { return { code: "ERROR_SIGNUP_ALREADY_DECIDED", signups: signups }; }
  signup.statusKey = input.statusKey;
  signup.decidedByName = managerName;
  signup.decidedAtMs = nowMs;
  signup.rejectReasonKey = input.statusKey === "rejected" ? input.rejectReasonKey : "";
  return { code: "SUCCESS_SIGNUP_DECIDED", signups: signups, signup: signup };
}

function describeSignupRejectReason(reasonKey) {
  var reason = STORE_SIGNUP_REJECT_REASONS.find(function (candidate) { return candidate.reasonKey === reasonKey; });
  return reason ? reason.reasonText : "O gestor não aprovou o cadastro.";
}

/* What the merchant can do after a refusal: fix and resend only makes sense when the data can change the answer. */
function describeSignupNextStep(rejectReasonKey) {
  if (rejectReasonKey === "already_listed") { return { nextStepKey: "claim_profile" }; }
  if (rejectReasonKey === "outside_city") { return { nextStepKey: "none" }; }
  return { nextStepKey: "resend" };
}

/* "5517991234567" -> "(17) 99123-4567"; anything else is shown as it came. */
function formatSignupWhatsappNumber(whatsappNumber) {
  var digits = String(whatsappNumber || "").replace(/^55/, "");
  var match = digits.match(/^(\d{2})(\d{4,5})(\d{4})$/);
  return match ? "(" + match[1] + ") " + match[2] + "-" + match[3] : String(whatsappNumber || "");
}

/* The request this device sent last (the demo has one merchant per device). */
function findLatestSignupOnDevice(storedSignups) {
  var list = storedSignups && Array.isArray(storedSignups.signups) ? storedSignups.signups : [];
  return list.length === 0 ? null : list[list.length - 1];
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    STORE_SIGNUP_RETENTION_DAYS: STORE_SIGNUP_RETENTION_DAYS, STORE_SIGNUP_ROLE_OPTIONS: STORE_SIGNUP_ROLE_OPTIONS,
    STORE_SIGNUP_WEEKDAY_KEYS: STORE_SIGNUP_WEEKDAY_KEYS, STORE_SIGNUP_STATUSES: STORE_SIGNUP_STATUSES, STORE_SIGNUP_REJECT_REASONS: STORE_SIGNUP_REJECT_REASONS,
    createEmptyStoreSignups: createEmptyStoreSignups, pruneStoreSignups: pruneStoreSignups, findListedBusinessWithSameName: findListedBusinessWithSameName,
    validateStoreSignupInput: validateStoreSignupInput, buildSignupBusinessSlug: buildSignupBusinessSlug, addStoreSignup: addStoreSignup,
    decideStoreSignup: decideStoreSignup, describeSignupRejectReason: describeSignupRejectReason, findLatestSignupOnDevice: findLatestSignupOnDevice,
    describeSignupNextStep: describeSignupNextStep, formatSignupWhatsappNumber: formatSignupWhatsappNumber
  };
}
