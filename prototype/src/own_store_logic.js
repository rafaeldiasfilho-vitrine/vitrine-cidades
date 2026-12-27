"use strict";
/* A store the merchant registered (pacote 2, 14/12): created from the approved signup, edited in #/editar-loja and shown in the
   vitrine only when approved and with at least one visible product. Pure functions; storage is in own_store_state.js. */

var ownStoreDeps = (typeof module !== "undefined" && module.exports) ? {
  normalizeDemoWhatsappNumber: require("./demo_share_logic.js").normalizeDemoWhatsappNumber,
  parseBrlPriceToCents: require("./merchant_demo_logic.js").parseBrlPriceToCents,
  cleanOwnText: require("./own_store_menu_logic.js").cleanOwnText, listOwnStoreProducts: require("./own_store_menu_logic.js").listOwnStoreProducts
} : { normalizeDemoWhatsappNumber: normalizeDemoWhatsappNumber, parseBrlPriceToCents: parseBrlPriceToCents, cleanOwnText: cleanOwnText, listOwnStoreProducts: listOwnStoreProducts };

var OWN_STORE_DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
var OWN_STORE_PAYMENT_OPTIONS = ["Pix", "Dinheiro", "Cartão na entrega", "Cartão na retirada"];
var OWN_STORE_COVER_BY_CATEGORY = {
  lanchonetes: { coverEmoji: "🍔", coverGradient: ["#FFE29A", "#FFC527"] }, "comida-caseira": { coverEmoji: "🍲", coverGradient: ["#FBD3DC", "#F2A7B8"] },
  sorveterias: { coverEmoji: "🍦", coverGradient: ["#CDEBDB", "#9AD3B5"] }, japonesa: { coverEmoji: "🍣", coverGradient: ["#E3E8F5", "#B9C6E8"] }
};
/* The menu editor exists for food only; other types (salão, oficina, varejo, farmácia) come in their own editors. */
var OWN_STORE_EDITABLE_CATEGORIES = Object.keys(OWN_STORE_COVER_BY_CATEGORY);

function isValidOwnClock(clockText) { return typeof clockText === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(clockText); }

/* A store starts with the data the merchant gave in the signup: same days and hours every open day, empty menu. */
function createOwnStoreFromSignup(signup) {
  if (!signup || signup.statusKey !== "approved") { return { code: "ERROR_SIGNUP_NOT_APPROVED" }; }
  if (OWN_STORE_EDITABLE_CATEGORIES.indexOf(signup.categorySlug) === -1) { return { code: "ERROR_EDITOR_NOT_AVAILABLE_FOR_CATEGORY" }; }
  var weeklyHours = {};
  OWN_STORE_DAY_KEYS.forEach(function (dayKey) { weeklyHours[dayKey] = signup.weeklyHours ? signup.weeklyHours[dayKey] :
    (signup.openDays.indexOf(dayKey) !== -1 ? [[signup.opensAt, signup.closesAt]] : []); });
  if (!validOwnWeek(weeklyHours)) { return {code:"ERROR_DETAILS_HOURS_INVALID"}; }
  weeklyHours = JSON.parse(JSON.stringify(weeklyHours));
  return { code: "SUCCESS_OWN_STORE_CREATED", store: {
    signupId: signup.signupId, businessSlug: signup.businessSlug, businessName: signup.businessName, categorySlug: signup.categorySlug,
    addressLine: signup.addressLine, whatsappNumber: signup.whatsappNumber, shortDescription: "", weeklyHours: weeklyHours,
    deliveryAvailable: signup.deliveryAvailable, pickupAvailable: signup.pickupAvailable, deliveryFeeCents: null, avgPrepMinutes: 30,
    paymentMethods: ["Pix", "Dinheiro"], sections: []
  } };
}

/* detailsInput.days: { mon: { isOpen, opensAt, closesAt }, ... }; deliveryFeeText blank = "a combinar no WhatsApp". */
function updateOwnStoreDetails(store, detailsInput) {
  var input = detailsInput || {};
  var addressLine = ownStoreDeps.cleanOwnText(input.addressLine, 100);
  if (addressLine.length < 5) { return { code: "ERROR_DETAILS_ADDRESS_MISSING", store: store }; }
  var whatsappResult = ownStoreDeps.normalizeDemoWhatsappNumber(String(input.whatsappText || ""));
  if (whatsappResult.code !== "SUCCESS_NUMBER_NORMALIZED") { return { code: "ERROR_DETAILS_WHATSAPP_INVALID", store: store }; }
  var weeklyHours = {};
  var openDaysCount = 0;
  for (var dayIndex = 0; dayIndex < OWN_STORE_DAY_KEYS.length; dayIndex += 1) {
    var dayKey = OWN_STORE_DAY_KEYS[dayIndex];
    var day = (input.days || {})[dayKey] || { isOpen: false };
    if (!day.isOpen) { weeklyHours[dayKey] = []; continue; }
    if (!isValidOwnClock(day.opensAt) || !isValidOwnClock(day.closesAt) || day.opensAt === day.closesAt) { return { code: "ERROR_DETAILS_HOURS_INVALID", store: store, dayKey: dayKey }; }
    weeklyHours[dayKey] = [[day.opensAt, day.closesAt]].concat((store.weeklyHours[dayKey] || []).slice(1));
    openDaysCount += 1;
  }
  if (!validOwnWeek(weeklyHours)) { return {code:"ERROR_DETAILS_HOURS_INVALID", store:store}; }
  if (openDaysCount === 0) { return { code: "ERROR_DETAILS_NO_OPEN_DAY", store: store }; }
  if (!input.deliveryAvailable && !input.pickupAvailable) { return { code: "ERROR_DETAILS_NO_HANDOFF", store: store }; }
  var feeText = String(input.deliveryFeeText == null ? "" : input.deliveryFeeText).trim();
  var deliveryFeeCents = null;
  if (input.deliveryAvailable && feeText !== "") {
    deliveryFeeCents = ownStoreDeps.parseBrlPriceToCents(feeText);
    if (deliveryFeeCents === null) { return { code: "ERROR_DETAILS_FEE_INVALID", store: store }; }
  }
  var prepMinutes = Number(input.avgPrepMinutes);
  if (!Number.isInteger(prepMinutes) || prepMinutes < 5 || prepMinutes > 180) { return { code: "ERROR_DETAILS_PREP_INVALID", store: store }; }
  var paymentMethods = OWN_STORE_PAYMENT_OPTIONS.filter(function (option) { return (input.paymentMethods || []).indexOf(option) !== -1; });
  if (paymentMethods.length === 0) { return { code: "ERROR_DETAILS_NO_PAYMENT", store: store }; }
  return { code: "SUCCESS_DETAILS_SAVED", store: Object.assign({}, store, {
    addressLine: addressLine, whatsappNumber: whatsappResult.whatsappNumber, weeklyHours: weeklyHours, deliveryAvailable: Boolean(input.deliveryAvailable),
    pickupAvailable: Boolean(input.pickupAvailable), deliveryFeeCents: input.deliveryAvailable ? deliveryFeeCents : null, avgPrepMinutes: prepMinutes,
    paymentMethods: paymentMethods, shortDescription: ownStoreDeps.cleanOwnText(input.shortDescription, 80)
  }) };
}

function listVisibleOwnProducts(store) { return ownStoreDeps.listOwnStoreProducts(store).filter(function (product) { return !product.hidden; }); }

/* In the vitrine only when the manager approved the signup and there is something to order. */
function isOwnStorePublished(store, signup) {
  return Boolean(store && signup && signup.statusKey === "approved" && signup.signupId === store.signupId && listVisibleOwnProducts(store).length > 0);
}

/* The object the rest of the app already knows how to draw (same shape as the demo food shops). */
function buildBusinessFromOwnStore(store) {
  var cover = OWN_STORE_COVER_BY_CATEGORY[store.categorySlug] || OWN_STORE_COVER_BY_CATEGORY.lanchonetes;
  return {
    businessSlug: store.businessSlug, businessName: store.businessName, categorySlug: store.categorySlug, verificationStatus: "claimed", merchantPlan: "free",
    shortDescription: store.shortDescription || "Loja nova na vitrine", coverEmoji: cover.coverEmoji, coverGradient: cover.coverGradient,
    whatsappNumber: store.whatsappNumber, addressLine: store.addressLine, paymentMethods: store.paymentMethods.slice(), deliveryAvailable: store.deliveryAvailable,
    pickupAvailable: store.pickupAvailable, deliveryFeeCents: store.deliveryFeeCents, avgPrepMinutes: store.avgPrepMinutes, isHighlighted: false,
    weeklyHours: store.weeklyHours, isOwnStore: true,
    menuSections: store.sections.map(function (section) {
      return { sectionName: section.sectionName, products: section.products.filter(function (product) { return !product.hidden; }).map(function (product) {
        return { productSlug: product.productSlug, productName: product.productName, productDescription: product.productDescription, priceCents: product.priceCents, soldOut: product.soldOut };
      }) };
    }).filter(function (section) { return section.products.length > 0; })
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    validOwnWeek: validOwnWeek,
    OWN_STORE_DAY_KEYS: OWN_STORE_DAY_KEYS, OWN_STORE_PAYMENT_OPTIONS: OWN_STORE_PAYMENT_OPTIONS, OWN_STORE_EDITABLE_CATEGORIES: OWN_STORE_EDITABLE_CATEGORIES,
    createOwnStoreFromSignup: createOwnStoreFromSignup, updateOwnStoreDetails: updateOwnStoreDetails, isOwnStorePublished: isOwnStorePublished,
    listVisibleOwnProducts: listVisibleOwnProducts, buildBusinessFromOwnStore: buildBusinessFromOwnStore
  };
}

function validOwnWeek(hours) {
  var occupied = new Set();
  function minutes(time) { return Number(time.slice(0,2))*60 + Number(time.slice(3)); }
  return OWN_STORE_DAY_KEYS.every(function (key, i) {
    return Array.isArray(hours[key]) && hours[key].every(function (pair) {
      if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(isValidOwnClock) || pair[0] === pair[1]) { return false; }
      var end = minutes(pair[1]) + (pair[0] > pair[1] ? 1440 : 0);
      for (var j = minutes(pair[0]); j < end; j++) {
        var slot = (1440 * i + j) % 10080;
        if (occupied.has(slot)) { return false; }
        occupied.add(slot);
      }
      return true;
    });
  });
}
