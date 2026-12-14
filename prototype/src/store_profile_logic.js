"use strict";
/* Extra content of a real shop (RD Engenharia): the sheet of each service (what it is, who needs it, what to bring, the steps),
   "O que eu preciso?", the expiry reminder, "Quem assina", the FAQ, guides and map links. All of it comes from business.profile
   (data/rd_engenharia_profile_data.js, copied from the company site). Nothing here promises a price or a deadline. Pure, no DOM. */

var EXPIRY_MONTH_PATTERN = /^(0[1-9]|1[0-2])\/(20\d{2})$/;
var PROFILE_GUIDE_SLUG_PATTERN = /^guias\/[a-z0-9-]+$/;
var PROFILE_MAPS_LINK_PATTERN = /^https:\/\/www\.google\.com\/maps\/[^\s"'<>]+$/;

var SAMPLE_SRC_PATTERN = /^assets\/samples\/[a-z0-9-]+\.(svg|webp|png)$/;

function readStoreProfile(business) {
  return business && business.profile && typeof business.profile === "object" ? business.profile : null;
}

/* The sheet of one service: from the company's own text, the documents the client brings and the four steps of the area. */
function buildServiceSheet(business, serviceSlug) {
  var profile = readStoreProfile(business);
  if (!profile) { return { code: "ERROR_NO_PROFILE" }; }
  var serviceLink = profile.services && profile.services[serviceSlug];
  var area = serviceLink && profile.areas && profile.areas[serviceLink.areaSlug];
  var item = area && area.items && area.items[serviceLink.itemName];
  if (!item) { return { code: "ERROR_SERVICE_NOT_IN_PROFILE" }; }
  return {
    code: "SUCCESS_SHEET_BUILT", areaLabel: area.label, whatText: item.text, whoText: item.who, deliverableText: area.deliverable,
    documents: area.documents || [], steps: area.steps || [], costDriversText: area.costDrivers || "", faq: area.faq || []
  };
}

/* "O que eu preciso?": the situations of a profile, and the services that the ticked ones point to (each service once, in order). */
function listWizardProfiles(business) {
  var profile = readStoreProfile(business);
  return profile && profile.wizard ? profile.wizard.profiles.map(function (wizardProfile) {
    return { id: wizardProfile.id, name: wizardProfile.name, situations: wizardProfile.situations.map(function (situation) { return situation.text; }) };
  }) : [];
}

function computeWizardResult(business, profileId, pickedSituationIndexes) {
  var profile = readStoreProfile(business);
  var wizardProfile = profile && profile.wizard && profile.wizard.profiles.find(function (candidate) { return candidate.id === profileId; });
  if (!wizardProfile) { return { code: "ERROR_UNKNOWN_WIZARD_PROFILE", suggestions: [] }; }
  var pickedIndexes = (Array.isArray(pickedSituationIndexes) ? pickedSituationIndexes : []).filter(function (situationIndex) {
    return Number.isInteger(situationIndex) && situationIndex >= 0 && situationIndex < wizardProfile.situations.length;
  });
  if (pickedIndexes.length === 0) { return { code: "ERROR_NOTHING_PICKED", suggestions: [] }; }
  var seenResultKeys = {};
  var suggestions = [];
  pickedIndexes.forEach(function (situationIndex) {
    wizardProfile.situations[situationIndex].results.forEach(function (resultKey) {
      var result = profile.wizard.results[resultKey];
      if (!result || seenResultKeys[resultKey]) { return; }
      seenResultKeys[resultKey] = true;
      suggestions.push({ resultKey: resultKey, name: result.name, text: result.text, serviceSlug: result.serviceSlug });
    });
  });
  return { code: "SUCCESS_WIZARD_RESULT", suggestions: suggestions };
}

/* Expiry reminder: no data is stored; it only prepares the WhatsApp message (the site's form is the one place that saves a request). */
function buildExpiryReminderMessage(business, reminderInput) {
  var profile = readStoreProfile(business);
  var input = reminderInput || {};
  var reminderDocument = profile && (profile.reminderDocuments || []).find(function (candidate) { return candidate.key === input.documentKey; });
  if (!reminderDocument) { return { code: "ERROR_UNKNOWN_REMINDER_DOCUMENT" }; }
  var customerName = typeof input.customerName === "string" ? input.customerName.replace(/\s+/g, " ").trim().slice(0, 60) : "";
  if (customerName === "") { return { code: "ERROR_REQUEST_NAME_MISSING" }; }
  var expiryText = typeof input.expiryMonthText === "string" ? input.expiryMonthText.trim() : "";
  if (expiryText !== "" && !EXPIRY_MONTH_PATTERN.test(expiryText)) { return { code: "ERROR_EXPIRY_MONTH_INVALID" }; }
  var lines = ["*Lembrete de vencimento pela Vitrine*", "", "*" + business.businessName + "*", "Documento: " + reminderDocument.label,
    "Vence em: " + (expiryText || "não sei a data"), "Nome: " + customerName, "", "Quero ser avisado antes de vencer. Obrigado!"];
  return { code: "SUCCESS_REMINDER_MESSAGE_BUILT", messageText: lines.join("\n"), tipText: reminderDocument.tip || "" };
}

/* FAQ with a link to the full guide on the company site when there is one (the guide must be one the profile lists). */
function listProfileFaq(business) {
  var profile = readStoreProfile(business);
  if (!profile || !Array.isArray(profile.faq)) { return []; }
  return profile.faq.map(function (faqItem) {
    return { question: faqItem.q, answer: faqItem.a, guideUrl: buildProfileGuideUrl(profile, faqItem.guideSlug) };
  });
}

function buildProfileGuideUrl(profile, guideSlug) {
  var isListed = typeof guideSlug === "string" && PROFILE_GUIDE_SLUG_PATTERN.test(guideSlug) &&
    (profile.guides || []).some(function (guide) { return guide.slug === guideSlug; });
  return isListed && /^https:\/\/[a-z0-9.-]+$/.test(profile.siteBaseUrl || "") ? profile.siteBaseUrl + "/" + guideSlug : "";
}

function listProfileGuides(business) {
  var profile = readStoreProfile(business);
  return profile && Array.isArray(profile.guides) ? profile.guides.map(function (guide) {
    return { title: guide.title, introText: guide.intro, guideUrl: buildProfileGuideUrl(profile, guide.slug) };
  }).filter(function (guide) { return guide.guideUrl !== ""; }) : [];
}

/* "Quem assina": responsible engineer, CREA, studies and the company's registration. Photo only when the owner sent one. */
function buildProfileLeadCard(business) {
  var profile = readStoreProfile(business);
  if (!profile || !profile.lead || !profile.lead.name) { return { code: "ERROR_NO_LEAD" }; }
  var leadPhoto = typeof profile.lead.photo === "string" && /^assets\/brand\/[a-z0-9-]+\.(webp|png|jpg)$/.test(profile.lead.photo) ? profile.lead.photo : "";
  return {
    code: "SUCCESS_LEAD_BUILT", name: profile.lead.name, role: profile.lead.role || "", creaText: profile.lead.crea || "",
    education: profile.lead.education || [], photoSrc: leadPhoto,
    companyLines: profile.company ? ["CNPJ " + profile.company.cnpj + " · ativo desde " + profile.company.openSince] : []
  };
}

/* Fictional sample documents (an invented PGR cover, say) to show what the client receives. Only an entry that declares itself an
   example (isExample), with a picture inside assets/samples/ and a caption, is ever shown, so nothing unmarked can look official. */
function listProfileSampleDocuments(business) {
  var profile = readStoreProfile(business);
  return (profile && Array.isArray(profile.sampleDocuments) ? profile.sampleDocuments : []).filter(function (sample) {
    return sample && sample.isExample === true && typeof sample.src === "string" && SAMPLE_SRC_PATTERN.test(sample.src) &&
      typeof sample.title === "string" && sample.title.trim() !== "" && typeof sample.caption === "string" && sample.caption.trim() !== "";
  }).map(function (sample) {
    return { title: sample.title.trim(), caption: sample.caption.trim(), src: sample.src, coverSrc: SAMPLE_SRC_PATTERN.test(sample.coverSrc || "") ? sample.coverSrc : "", serviceSlug: typeof sample.serviceSlug === "string" ? sample.serviceSlug : "" };
  });
}

function buildProfileMapLinks(business) {
  var profile = readStoreProfile(business);
  var mapLinks = profile && profile.mapLinks;
  if (!mapLinks) { return { code: "ERROR_NO_MAP_LINKS", links: [] }; }
  var links = [];
  if (PROFILE_MAPS_LINK_PATTERN.test(mapLinks.directionsUrl || "")) { links.push({ label: "Como chegar", linkUrl: mapLinks.directionsUrl }); }
  if (PROFILE_MAPS_LINK_PATTERN.test(mapLinks.placeUrl || "")) { links.push({ label: "Ver no Google Maps", linkUrl: mapLinks.placeUrl }); }
  return { code: links.length ? "SUCCESS_MAP_LINKS_BUILT" : "ERROR_NO_MAP_LINKS", links: links };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    readStoreProfile: readStoreProfile, buildServiceSheet: buildServiceSheet, listWizardProfiles: listWizardProfiles, computeWizardResult: computeWizardResult,
    buildExpiryReminderMessage: buildExpiryReminderMessage, listProfileFaq: listProfileFaq, listProfileGuides: listProfileGuides,
    buildProfileLeadCard: buildProfileLeadCard, listProfileSampleDocuments: listProfileSampleDocuments, buildProfileMapLinks: buildProfileMapLinks
  };
}
