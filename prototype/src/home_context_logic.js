"use strict";
/* Home "contextual" highlights (pure): what the blue top of the home shows, picked from the clock, the shops open
   now, the bag and the duty roster. Only real app data: no weather, nothing invented. Pharmacies never get a promo. */

var homeContextApi = (typeof module !== "undefined" && module.exports)
  ? Object.assign({}, require("./business_hours_logic.js"), require("./pharmacy_duty_logic.js"), require("./device_actions_logic.js"), require("./city_clock_logic.js"))
  : { getBusinessOpenStatus: getBusinessOpenStatus, findPharmacyOnDutyForDate: findPharmacyOnDutyForDate, buildPharmacyCallAction: buildPharmacyCallAction,
      getCityClockParts: getCityClockParts };

var HOME_HIGHLIGHTS_MAX = 4;
var HOME_WEEKEND_NIGHT_CATEGORIES = ["japonesa", "lanchonetes"];

function isHomeReferenceDate(referenceDate) {
  return referenceDate instanceof Date && !isNaN(referenceDate.getTime());
}

function isHomePharmacyBusiness(business) {
  return Boolean(business) && (Array.isArray(business.pharmacyProducts) || business.categorySlug === "farmacias");
}

function isHomeBusinessOpenAt(business, referenceDate) {
  return homeContextApi.getBusinessOpenStatus(business && business.weeklyHours, referenceDate).isOpenNow === true;
}

function findHomeOfferProduct(business, productSlug) {
  var sections = Array.isArray(business.menuSections) ? business.menuSections : [];
  var sectionIndex;
  for (sectionIndex = 0; sectionIndex < sections.length; sectionIndex += 1) {
    var products = Array.isArray(sections[sectionIndex].products) ? sections[sectionIndex].products : [];
    var found = products.find(function (product) { return product && product.productSlug === productSlug; });
    if (found) { return found; }
  }
  return null;
}

function formatHomeClockText(referenceDate) {
  var cityNow = homeContextApi.getCityClockParts(referenceDate); /* Ibirá's wall clock, whatever the visitor's time zone */
  return String(cityNow.hours).padStart(2, "0") + ":" + String(cityNow.minutes).padStart(2, "0");
}

/* "R$ 18" for whole reais, "R$ 18,90" otherwise: short enough for the tilted tag. */
function formatShortPriceTag(priceCents) {
  var reais = Math.floor(priceCents / 100);
  var cents = priceCents % 100;
  return "R$ " + reais + (cents === 0 ? "" : "," + String(cents).padStart(2, "0"));
}

function listDailyOffers(allBusinesses, referenceDate) {
  if (!Array.isArray(allBusinesses) || !isHomeReferenceDate(referenceDate)) { return { code: "ERROR_INVALID_INPUT", offers: [] }; }
  var offers = [];
  allBusinesses.forEach(function (business) {
    if (!business || isHomePharmacyBusiness(business) || !business.dailyOffer) { return; }
    var offer = business.dailyOffer;
    if (!Number.isInteger(offer.toCents) || !Number.isInteger(offer.fromCents)) { return; }
    var product = findHomeOfferProduct(business, offer.productSlug);
    if (!product || product.soldOut === true || !isHomeBusinessOpenAt(business, referenceDate)) { return; }
    offers.push({ businessSlug: business.businessSlug, businessName: business.businessName, categorySlug: business.categorySlug,
      productSlug: product.productSlug, productName: product.productName, fromCents: offer.fromCents, toCents: offer.toCents });
  });
  return { code: "SUCCESS_OFFERS_LISTED", offers: offers };
}

function buildOfferHighlight(kind, offer, reasonText, actionLabel) {
  return { kind: kind, reasonText: reasonText,
    sentenceParts: [{ text: "Hoje tem ", isHighlighted: false }, { text: offer.productName, isHighlighted: true },
      { text: " por ", isHighlighted: false }, { text: formatShortPriceTag(offer.toCents), isHighlighted: true },
      { text: " na " + offer.businessName, isHighlighted: false }],
    actionLabel: actionLabel, actionRoute: "#/loja/" + offer.businessSlug + "/" + offer.productSlug,
    businessSlug: offer.businessSlug, tagText: formatShortPriceTag(offer.toCents) };
}

function pickMealHighlight(offers, referenceDate) {
  var cityNow = homeContextApi.getCityClockParts(referenceDate);
  var minuteOfDay = cityNow.hours * 60 + cityNow.minutes;
  var mealName = null;
  if (minuteOfDay >= 11 * 60 && minuteOfDay < 14 * 60) { mealName = minuteOfDay < 12 * 60 ? "quase hora do almoço" : "hora do almoço"; }
  if (minuteOfDay >= 18 * 60 && minuteOfDay < 22 * 60) { mealName = minuteOfDay < 19 * 60 ? "quase hora do jantar" : "hora do jantar"; }
  if (!mealName || offers.length === 0) { return null; }
  return buildOfferHighlight("meal", offers[0], formatHomeClockText(referenceDate) + " · " + mealName, "Pedir agora");
}

function pickWeekendHighlight(offers, referenceDate, usedSlugs) {
  var cityNow = homeContextApi.getCityClockParts(referenceDate);
  var weekday = cityNow.weekday;
  if ((weekday !== 5 && weekday !== 6) || cityNow.hours < 18) { return null; }
  var offer = offers.find(function (candidate) {
    return HOME_WEEKEND_NIGHT_CATEGORIES.indexOf(candidate.categorySlug) !== -1 && usedSlugs.indexOf(candidate.businessSlug) === -1;
  });
  if (!offer) { return null; }
  var reasonText = formatHomeClockText(referenceDate) + " · " + (weekday === 5 ? "sexta" : "sábado") + " à noite";
  return buildOfferHighlight("weekend", offer, reasonText, "Ver oferta");
}

/* The first closed store holding bag items: "Sua sacola espera a <loja> abrir às 18:00". */
function pickBagHighlight(allBusinesses, cartState, referenceDate) {
  var cartItems = cartState && Array.isArray(cartState.items) ? cartState.items : [];
  var itemIndex;
  for (itemIndex = 0; itemIndex < cartItems.length; itemIndex += 1) {
    var cartSlug = cartItems[itemIndex] && cartItems[itemIndex].businessSlug;
    var business = allBusinesses.find(function (candidate) { return candidate && candidate.businessSlug === cartSlug; });
    if (!business) { continue; }
    var openStatus = homeContextApi.getBusinessOpenStatus(business.weeklyHours, referenceDate);
    if (openStatus.code !== "SUCCESS_CLOSED" || !openStatus.nextOpeningLabel) { continue; }
    var whenText = openStatus.nextOpeningLabel.replace(/^abre (hoje )?/, "");
    return { kind: "bag", reasonText: formatHomeClockText(referenceDate) + " · sua sacola",
      sentenceParts: [{ text: "Sua sacola espera a ", isHighlighted: false }, { text: business.businessName, isHighlighted: true },
        { text: " abrir " + whenText, isHighlighted: false }],
      actionLabel: "Ver sacola", actionRoute: "#/carrinho", businessSlug: business.businessSlug, tagText: "Sacola" };
  }
  return null;
}

function pickDutyHighlight(allBusinesses, dutyRotation, referenceDate) {
  var dutyResult = homeContextApi.findPharmacyOnDutyForDate(dutyRotation, referenceDate);
  if (dutyResult.code !== "SUCCESS_DUTY_FOUND") { return null; }
  var pharmacy = allBusinesses.find(function (candidate) { return candidate && candidate.businessSlug === dutyResult.pharmacySlug; });
  if (!pharmacy) { return null; }
  var openStatus = homeContextApi.getBusinessOpenStatus(pharmacy.weeklyHours, referenceDate);
  var hoursText = openStatus.isOpenNow ? ", aberta até " + openStatus.closesLabel.replace(/^fecha às /, "") : ", atende fora do horário normal";
  var callAction = homeContextApi.buildPharmacyCallAction(pharmacy.phoneLine);
  return { kind: "duty", reasonText: "Farmácia de plantão",
    sentenceParts: [{ text: "Plantão hoje: ", isHighlighted: false }, { text: pharmacy.businessName, isHighlighted: true },
      { text: hoursText, isHighlighted: false }],
    actionLabel: "Ligar", actionRoute: callAction.code === "SUCCESS_LINK_BUILT" ? callAction.linkUrl : null,
    isDemoCall: callAction.code === "SUCCESS_DEMO_CALL", businessSlug: pharmacy.businessSlug, tagText: "Plantão" };
}

function pickHomeHighlights(allBusinesses, dutyRotation, cartState, referenceDate) {
  if (!Array.isArray(allBusinesses) || !isHomeReferenceDate(referenceDate)) { return { code: "ERROR_INVALID_INPUT", highlights: [] }; }
  var offers = listDailyOffers(allBusinesses, referenceDate).offers;
  var contextual = [];
  var bagHighlight = pickBagHighlight(allBusinesses, cartState, referenceDate);
  if (bagHighlight) { contextual.push(bagHighlight); }
  var mealHighlight = pickMealHighlight(offers, referenceDate);
  if (mealHighlight) { contextual.push(mealHighlight); }
  var weekendHighlight = pickWeekendHighlight(offers, referenceDate, mealHighlight ? [mealHighlight.businessSlug] : []);
  if (weekendHighlight) { contextual.push(weekendHighlight); }
  var dutyHighlight = pickDutyHighlight(allBusinesses, dutyRotation, referenceDate);
  var highlights = contextual.slice(0, dutyHighlight ? HOME_HIGHLIGHTS_MAX - 1 : HOME_HIGHLIGHTS_MAX);
  if (dutyHighlight) { highlights.push(dutyHighlight); }
  return { code: "SUCCESS_HIGHLIGHTS_PICKED", highlights: highlights };
}

/* Shop initials for the coloured squares: first and last word longer than 2 letters ("Lanchonete do Trevo" -> "LT"). */
function buildHomeStoreInitials(businessName) {
  var words = String(businessName || "").split(/\s+/).filter(function (word) { return word.length > 2; });
  if (words.length === 0) { return "?"; }
  var lastWord = words.length > 1 ? words[words.length - 1] : "";
  return (words[0].charAt(0) + lastWord.charAt(0)).toUpperCase();
}

var HOME_STORE_PASTELS = ["#FFE2A8", "#CDEBDD", "#DCE6F5", "#FFD9E0", "#EADFF2", "#F3E6D3"];

/* The shop's own light cover colour when it is pastel (every channel at least A0), else one fixed pastel per slug. */
function pickHomeStorePastel(business) {
  var firstColor = business && Array.isArray(business.coverGradient) ? business.coverGradient[0] : "";
  if (/^#[0-9A-Fa-f]{6}$/.test(firstColor) && [1, 3, 5].every(function (start) { return parseInt(firstColor.slice(start, start + 2), 16) >= 0xA0; })) {
    return firstColor;
  }
  var slugText = String(business && business.businessSlug || "");
  var hash = 0;
  for (var charIndex = 0; charIndex < slugText.length; charIndex += 1) { hash = (hash + slugText.charCodeAt(charIndex)) % HOME_STORE_PASTELS.length; }
  return HOME_STORE_PASTELS[hash];
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { pickHomeHighlights: pickHomeHighlights, listDailyOffers: listDailyOffers, formatShortPriceTag: formatShortPriceTag,
    buildHomeStoreInitials: buildHomeStoreInitials, pickHomeStorePastel: pickHomeStorePastel };
}
