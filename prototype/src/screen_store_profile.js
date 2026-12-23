"use strict";
/* Extra blocks of a real shop's page (RD Engenharia): how it works, "O que eu preciso?", the sheet of each service, who signs,
   FAQ, guides, expiry reminder and map links. Rules live in store_profile_logic.js; the content in business.profile. */

function buildProfileListHtml(listItems, listClass) {
  return '<ul class="' + listClass + '">' + listItems.map(function (listItem) { return "<li>" + escapeHtmlText(listItem) + "</li>"; }).join("") + "</ul>";
}

function buildProfileStepsHtml(steps) {
  return '<ol class="profile-steps">' + steps.map(function (step) {
    return '<li><strong>' + escapeHtmlText(step.t || step.title) + "</strong> " + escapeHtmlText(step.d || step.text) + "</li>";
  }).join("") + "</ol>";
}

function buildProfileFoldHtml(foldTitle, foldId, innerHtml) {
  return '<details class="profile-fold" id="' + foldId + '"><summary class="profile-fold-summary">' + escapeHtmlText(foldTitle) + '</summary><div class="profile-fold-body">' + innerHtml + "</div></details>";
}

/* Above the service list: the four steps and the "O que eu preciso?" guide. */
function buildStoreProfileTopHtml(business) {
  var profile = readStoreProfile(business);
  if (!profile) { return ""; }
  var wizardHtml = '<p class="muted-text">Conte a sua situação e veja quais serviços podem servir.</p><div class="profile-choice-row" role="group" aria-label="Quem é você">' +
    listWizardProfiles(business).map(function (wizardProfile) {
      return '<button type="button" class="ghost-button profile-choice" data-wizard-profile="' + escapeHtmlText(wizardProfile.id) + '" aria-pressed="false">' + escapeHtmlText(wizardProfile.name) + "</button>";
    }).join("") + '</div><div id="wizard-questions"></div><div id="wizard-result" aria-live="polite"></div>';
  return '<section class="menu-section profile-how"><h2 class="section-heading">Como funciona</h2>' + buildProfileStepsHtml(profile.howItWorks || []) + "</section>" +
    buildProfileFoldHtml("Não sabe o que precisa?", "wizard-fold", wizardHtml);
}

/* The fictional sample of a document sits in the service's own row, just before the document's name: a small cover; a tap opens the
   cover and a sample page large. A service without a sample (or a shop without a profile) gets nothing. */
function buildServiceSampleThumbHtml(business, service) {
  var samples = listProfileSampleDocuments(business);
  var sampleIndex = samples.findIndex(function (sample) { return sample.serviceSlug === service.serviceSlug; });
  if (sampleIndex < 0) { return ""; }
  var sample = samples[sampleIndex];
  return '<button type="button" class="profile-sample-button service-row-sample" data-sample-index="' + sampleIndex + '" aria-label="Ampliar: ' + escapeHtmlText(sample.title) + '">' +
    '<img src="' + escapeHtmlText(sample.coverSrc || sample.src) + '" alt="" width="794" height="1123" loading="lazy"><span class="profile-sample-tag">Exemplo</span></button>';
}

function describeSampleCardLabel(title) {
  var label = String(title).replace(/^Exemplo de /, "");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/* The opened sample: the big pictures plus, beside them (below on a phone), the service's name, price line, description and its two
   buttons, so the person can ask for a quote or read more right from the document. options.fromDetail hides "Saiba mais" when the
   sample was opened from that very sheet. */
function openSampleDocumentSheet(sample, opener, business, options) {
  var overlayElement = document.createElement("div");
  overlayElement.className = "sheet-overlay";
  var altText = escapeHtmlText(sample.title) + " (exemplo ilustrativo, dados inventados)";
  var service = business && sample.serviceSlug ? findServiceBySlug(business, sample.serviceSlug) : null;
  var kindLabels = business ? describeServiceRequestKind(business) : { buttonLabel: "Pedir orçamento" };
  var infoHtml = "";
  if (service) {
    var price = describeServicePrice(service);
    var hasDetail = !(options && options.fromDetail) && buildServiceSheet(business, service.serviceSlug).code === "SUCCESS_SHEET_BUILT";
    infoHtml = '<aside class="sample-sheet-info"><p class="sample-sheet-service">' + escapeHtmlText(service.serviceName) + '</p>' +
      '<p class="sample-sheet-price">' + escapeHtmlText(price.priceText) + '</p>' +
      '<p class="sample-sheet-description">' + escapeHtmlText(service.serviceDescription) + '</p>' +
      '<div class="sample-sheet-actions">' + (typeof PILOT_MODE !== "undefined" && PILOT_MODE ? "" : '<button type="button" class="primary-button" id="sample-sheet-request" style="margin:0">' + escapeHtmlText(kindLabels.buttonLabel) + '</button>') +
      (hasDetail ? '<button type="button" class="ghost-button" id="sample-sheet-more">Saiba mais</button>' : "") + '</div></aside>';
  }
  overlayElement.innerHTML = '<div class="product-sheet profile-sheet sample-sheet" role="dialog" aria-modal="true" aria-labelledby="sample-sheet-title">' +
    '<div class="sheet-head"><h2 class="sheet-title" id="sample-sheet-title" tabindex="-1">' + escapeHtmlText(sample.title) + '</h2><button type="button" class="sheet-close-button" id="sample-sheet-close" aria-label="Fechar">✕</button></div>' +
    '<div class="sample-sheet-layout">' + infoHtml + '<div class="sample-sheet-pictures"><p class="muted-text">' + escapeHtmlText(sample.caption) + "</p>" +
    (sample.coverSrc ? '<h3>Capa</h3><img class="profile-sample-large" src="' + escapeHtmlText(sample.coverSrc) + '" alt="Capa: ' + altText + '" width="794" height="1123">' : "") +
    '<h3>Página de exemplo</h3><img class="profile-sample-large" src="' + escapeHtmlText(sample.src) + '" alt="Página: ' + altText + '" width="794" height="1123"></div></div></div>';
  wireSimpleSheet(overlayElement, "#sample-sheet-close", opener);
  var closeButton = overlayElement.querySelector("#sample-sheet-close");
  var requestButton = overlayElement.querySelector("#sample-sheet-request");
  if (requestButton) { requestButton.addEventListener("click", function () { closeButton.click(); openServiceRequestSheet(business, service, opener); }); }
  var moreButton = overlayElement.querySelector("#sample-sheet-more");
  if (moreButton) { moreButton.addEventListener("click", function () { closeButton.click(); openServiceDetailSheet(business, service, opener); }); }
  overlayElement.querySelector("#sample-sheet-title").focus();
}

/* Below the work photos and the Google reviews. */
function buildStoreProfileBottomHtml(business) {
  if (!readStoreProfile(business)) { return ""; } /* a shop without a profile (the garage, the salon) has none of these blocks */
  var leadCard = buildProfileLeadCard(business);
  var leadHtml = leadCard.code !== "SUCCESS_LEAD_BUILT" ? "" : '<section class="menu-section profile-lead"><h2 class="section-heading">Quem assina</h2>' +
    (leadCard.photoSrc ? '<img class="profile-lead-photo" src="' + escapeHtmlText(leadCard.photoSrc) + '" alt="" width="96" height="96">' : "") +
    '<p class="profile-lead-name">' + escapeHtmlText(leadCard.name) + '</p><p class="muted-text">' + escapeHtmlText(leadCard.role) + " · " + escapeHtmlText(leadCard.creaText) + "</p>" +
    buildProfileListHtml(leadCard.education, "profile-bullets") + leadCard.companyLines.map(function (companyLine) { return '<p class="muted-text">' + escapeHtmlText(companyLine) + "</p>"; }).join("") + "</section>";
  var faqHtml = listProfileFaq(business).map(function (faqItem) {
    return '<details class="profile-faq"><summary>' + escapeHtmlText(faqItem.question) + "</summary><p>" + escapeHtmlText(faqItem.answer) + "</p>" +
      (faqItem.guideUrl ? '<a class="link-button" href="' + escapeHtmlText(faqItem.guideUrl) + '" target="_blank" rel="noopener">Ler o guia completo</a>' : "") + "</details>";
  }).join("");
  var guidesHtml = listProfileGuides(business).map(function (guide) {
    return '<li class="profile-guide"><a href="' + escapeHtmlText(guide.guideUrl) + '" target="_blank" rel="noopener"><strong>' + escapeHtmlText(guide.title) + "</strong></a></li>";
  }).join("");
  var mapLinks = buildProfileMapLinks(business);
  var mapHtml = mapLinks.code !== "SUCCESS_MAP_LINKS_BUILT" ? "" : '<section class="menu-section profile-map"><h2 class="section-heading">Onde fica</h2><p class="muted-text">' + escapeHtmlText(business.addressLine) +
    '</p><div class="profile-choice-row">' + mapLinks.links.map(function (mapLink) {
      return '<a class="ghost-button" href="' + escapeHtmlText(mapLink.linkUrl) + '" target="_blank" rel="noopener">' + escapeHtmlText(mapLink.label) + "</a>";
    }).join("") + "</div></section>";
  return leadHtml + (faqHtml ? buildProfileFoldHtml("Dúvidas frequentes", "faq-fold", faqHtml) : "") +
    (guidesHtml ? buildProfileFoldHtml("Guias da RD", "guides-fold", '<ul class="profile-guides">' + guidesHtml + "</ul>") : "") +
    (typeof PILOT_MODE !== "undefined" && PILOT_MODE ? "" : buildProfileFoldHtml("Aviso de vencimento", "reminder-fold", buildReminderFormHtml(business))) + mapHtml;
}

function buildReminderFormHtml(business) {
  var profile = readStoreProfile(business);
  var documentOptions = ((profile && profile.reminderDocuments) || []).map(function (reminderDocument) {
    return '<option value="' + escapeHtmlText(reminderDocument.key) + '">' + escapeHtmlText(reminderDocument.label) + "</option>";
  }).join("");
  return buildRealServiceContactNoticeHtml(business) + '<p class="muted-text">A RD avisa você antes de o documento vencer. Aqui nada fica guardado: o aviso vai pelo WhatsApp.</p>' +
    '<div class="field-group"><label class="field-label" for="reminder-document">Documento</label><select id="reminder-document" class="field-input">' + documentOptions + "</select></div>" +
    '<p class="muted-text" id="reminder-tip"></p>' +
    '<div class="field-group"><label class="field-label" for="reminder-expiry">Vence em (opcional, mês/ano)</label><input id="reminder-expiry" class="field-input" maxlength="7" inputmode="numeric" placeholder="Ex.: 08/2027"></div>' +
    '<div class="field-group"><label class="field-label" for="reminder-name">Seu nome</label><input id="reminder-name" class="field-input" maxlength="60" autocomplete="given-name"></div>' +
    '<p class="field-error-text error-visible" id="reminder-error" role="alert"></p>' +
    '<button type="button" class="primary-button" id="reminder-make" style="margin:0">Preparar aviso</button><div id="reminder-result"></div>';
}

/* The message bubble plus the send button (the shop's own WhatsApp when the owner authorized it) and a copy button. */
function buildProfileSendHtml(business, messageText) {
  var numberResult = resolveServiceWhatsappNumber(business, typeof readStoredDemoWhatsappNumber === "function" ? readStoredDemoWhatsappNumber() : "");
  var linkResult = numberResult.whatsappNumber ? buildWhatsappShareLink(numberResult.whatsappNumber, messageText) : { code: "ERROR_NO_DEMO_NUMBER" };
  return '<div class="whatsapp-bubble service-message-preview">' + escapeHtmlText(messageText).replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>") + "</div>" +
    (linkResult.code === "SUCCESS_LINK_BUILT"
      ? '<a class="primary-button whatsapp-send-button" href="' + escapeHtmlText(linkResult.linkUrl) + '" target="_blank" rel="noopener">' + (numberResult.isRealShop ? "Abrir WhatsApp " + (business.businessSlug === "rd-engenharia" ? "da " : "de ") + escapeHtmlText(business.businessName) : "Enviar no WhatsApp de teste") + "</a>"
      : '<p class="muted-text">Demonstração: aqui abre o WhatsApp da loja.</p>');
}

function openServiceDetailSheet(business, service, opener) {
  var sheet = buildServiceSheet(business, service.serviceSlug);
  if (sheet.code !== "SUCCESS_SHEET_BUILT") { return; }
  var sampleForService = listProfileSampleDocuments(business).find(function (sample) { return sample.serviceSlug === service.serviceSlug; });
  var overlayElement = document.createElement("div");
  overlayElement.className = "sheet-overlay";
  overlayElement.innerHTML = '<div class="product-sheet profile-sheet" role="dialog" aria-modal="true" aria-labelledby="profile-sheet-title">' +
    '<div class="sheet-head"><h2 class="sheet-title" id="profile-sheet-title" tabindex="-1">' + escapeHtmlText(service.serviceName) + '</h2><button type="button" class="sheet-close-button" id="profile-sheet-close" aria-label="Fechar">✕</button></div>' +
    '<p class="muted-text">' + escapeHtmlText(sheet.areaLabel) + "</p>" +
    "<h3>O que é</h3><p>" + escapeHtmlText(sheet.whatText) + "</p><h3>Para quem</h3><p>" + escapeHtmlText(sheet.whoText) + "</p><h3>O que a RD entrega</h3><p>" + escapeHtmlText(sheet.deliverableText) + "</p>" +
    "<h3>O que levar ou mandar</h3>" + buildProfileListHtml(sheet.documents, "profile-bullets") + "<h3>Como funciona</h3>" + buildProfileStepsHtml(sheet.steps) +
    (sheet.costDriversText ? '<p class="muted-text">' + escapeHtmlText(sheet.costDriversText) + "</p>" : "") +
    (sampleForService ? '<button type="button" class="ghost-button" id="profile-sheet-sample">Ver exemplo de documento</button>' : "") +
    (typeof PILOT_MODE !== "undefined" && PILOT_MODE ? "" : '<p class="muted-text">Valor e prazo: a equipe confirma cada caso.</p><button type="button" class="primary-button" id="profile-sheet-request" style="margin:0">Pedir orçamento deste serviço</button>') + '</div>';
  var closeSheet = wireSimpleSheet(overlayElement, "#profile-sheet-close", opener);
  if (typeof PILOT_MODE === "undefined" || !PILOT_MODE) { overlayElement.querySelector("#profile-sheet-request").addEventListener("click", function () { closeSheet(); openServiceRequestSheet(business, service, opener); }); }
  var sampleButton = overlayElement.querySelector("#profile-sheet-sample");
  if (sampleButton) { sampleButton.addEventListener("click", function () { openSampleDocumentSheet(sampleForService, sampleButton, business, { fromDetail: true }); }); }
  overlayElement.querySelector("#profile-sheet-title").focus();
}

function wireProfileWizard(screenRootElement, business) {
  var questionsElement = screenRootElement.querySelector("#wizard-questions");
  var resultElement = screenRootElement.querySelector("#wizard-result");
  var profileButtons = screenRootElement.querySelectorAll("[data-wizard-profile]");
  profileButtons.forEach(function (profileButton) {
    profileButton.addEventListener("click", function () {
      profileButtons.forEach(function (otherButton) { otherButton.setAttribute("aria-pressed", String(otherButton === profileButton)); });
      var wizardProfile = listWizardProfiles(business).find(function (candidate) { return candidate.id === profileButton.getAttribute("data-wizard-profile"); });
      resultElement.innerHTML = "";
      questionsElement.innerHTML = '<fieldset class="profile-situations"><legend class="muted-text">Marque o que combina com você</legend>' + wizardProfile.situations.map(function (situationText, situationIndex) {
        return '<label class="profile-situation"><input type="checkbox" value="' + situationIndex + '"> <span>' + escapeHtmlText(situationText) + "</span></label>";
      }).join("") + '</fieldset><button type="button" class="primary-button" id="wizard-go" style="margin:0">Ver o que pode servir</button>';
      questionsElement.querySelector("#wizard-go").addEventListener("click", function () {
        var pickedIndexes = Array.prototype.map.call(questionsElement.querySelectorAll("input:checked"), function (checkbox) { return Number(checkbox.value); });
        var wizardResult = computeWizardResult(business, wizardProfile.id, pickedIndexes);
        if (wizardResult.code !== "SUCCESS_WIZARD_RESULT") { resultElement.innerHTML = '<p class="field-error-text error-visible" role="alert">Marque pelo menos uma situação.</p>'; return; }
        resultElement.innerHTML = '<ul class="profile-suggestions">' + wizardResult.suggestions.map(function (suggestion) {
          return '<li><strong>' + escapeHtmlText(suggestion.name) + "</strong><span>" + escapeHtmlText(suggestion.text) + '</span><button type="button" class="ghost-button" data-wizard-service="' + escapeHtmlText(suggestion.serviceSlug) + '">Ver detalhes</button></li>';
        }).join("") + "</ul>";
        resultElement.querySelectorAll("[data-wizard-service]").forEach(function (detailButton) {
          detailButton.addEventListener("click", function () {
            var service = findServiceBySlug(business, detailButton.getAttribute("data-wizard-service"));
            if (service) { openServiceDetailSheet(business, service, detailButton); }
          });
        });
      });
    });
  });
}

function wireProfileReminder(screenRootElement, business) {
  var documentSelect = screenRootElement.querySelector("#reminder-document");
  if (!documentSelect) { return; }
  var tipElement = screenRootElement.querySelector("#reminder-tip");
  function showTip() {
    var reminderDocument = readStoreProfile(business).reminderDocuments.find(function (candidate) { return candidate.key === documentSelect.value; });
    tipElement.textContent = reminderDocument && reminderDocument.tip ? reminderDocument.tip : "";
  }
  documentSelect.addEventListener("change", showTip);
  showTip();
  screenRootElement.querySelector("#reminder-make").addEventListener("click", function () {
    var messageResult = buildExpiryReminderMessage(business, { documentKey: documentSelect.value, customerName: screenRootElement.querySelector("#reminder-name").value, expiryMonthText: screenRootElement.querySelector("#reminder-expiry").value });
    var errorElement = screenRootElement.querySelector("#reminder-error");
    var errorTexts = { ERROR_REQUEST_NAME_MISSING: "Diga o seu nome.", ERROR_EXPIRY_MONTH_INVALID: "Use mês e ano, como 08/2027, ou deixe em branco." };
    if (messageResult.code !== "SUCCESS_REMINDER_MESSAGE_BUILT") { errorElement.textContent = errorTexts[messageResult.code] || "Não deu para preparar o aviso."; return; }
    errorElement.textContent = "";
    screenRootElement.querySelector("#reminder-result").innerHTML = buildProfileSendHtml(business, messageResult.messageText);
  });
}

function wireStoreProfile(screenRootElement, business) {
  if (!readStoreProfile(business)) { return; }
  screenRootElement.querySelectorAll("[data-service-detail]").forEach(function (detailButton) {
    detailButton.addEventListener("click", function () {
      var service = findServiceBySlug(business, detailButton.getAttribute("data-service-detail"));
      if (service) { openServiceDetailSheet(business, service, detailButton); }
    });
  });
  var samples = listProfileSampleDocuments(business);
  screenRootElement.querySelectorAll("[data-sample-index]").forEach(function (sampleButton) {
    sampleButton.addEventListener("click", function () { openSampleDocumentSheet(samples[Number(sampleButton.getAttribute("data-sample-index"))], sampleButton, business); });
  });
  wireProfileWizard(screenRootElement, business);
  wireProfileReminder(screenRootElement, business);
}
