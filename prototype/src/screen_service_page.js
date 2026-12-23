"use strict";
/* Página de uma loja de serviços (Especificação Mestra v1.1, seção 4.5): lista de serviços e "Pedir horário" (salão) ou
   "Pedir orçamento" (oficina) pelo WhatsApp. Sem cardápio, sem sacola. A oficina mostra também especialidades, como pedir
   e as fotos de trabalhos que o dono autorizou (galeria simples: toca e amplia). A mensagem é montada em service_request_logic.js. Na demonstração, o número do salão é fictício:
   só vai para o número que quem apresenta digitou (o mesmo da tela de pedido), senão a pessoa copia a mensagem. */

function buildServiceListHtml(business) {
  var kindLabels = describeServiceRequestKind(business);
  var isQuoteShop = readServiceRequestKind(business) === "quote";
  var sectionsHtml = business.serviceSections.map(function (serviceSection) {
    var rows = serviceSection.services.map(function (service) {
      var price = describeServicePrice(service);
      var duration = describeServiceDuration(service);
      var sampleThumbHtml = typeof buildServiceSampleThumbHtml === "function" ? buildServiceSampleThumbHtml(business, service) : "";
      return '<div class="service-row' + (sampleThumbHtml ? " service-row-has-sample" : "") + '">' + sampleThumbHtml + '<div class="service-row-text"><span class="service-row-name">' + escapeHtmlText(service.serviceName) + "</span>" +
        '<span class="service-row-price service-price-' + price.priceKind + '">' + escapeHtmlText(price.priceText) + "</span>" +
        '<span class="menu-product-description">' + escapeHtmlText(service.serviceDescription) + (duration ? " · " + escapeHtmlText(duration) : "") + "</span>" +
        (buildServiceSheet(business, service.serviceSlug).code === "SUCCESS_SHEET_BUILT" ? '<button type="button" class="link-button service-detail-button" data-service-detail="' + escapeHtmlText(service.serviceSlug) + '" aria-label="Ver detalhes: ' + escapeHtmlText(service.serviceName) + '">Ver detalhes</button>' : "") +
        "</div>" +
        (PILOT_MODE ? "" : '<button type="button" class="ghost-button service-request-button" data-service-slug="' + escapeHtmlText(service.serviceSlug) + '" aria-label="' +
        escapeHtmlText(kindLabels.buttonLabel) + ": " + escapeHtmlText(service.serviceName) + '">' + escapeHtmlText(kindLabels.buttonLabel) + "</button>") + "</div>";
    }).join("");
    return '<section class="menu-section service-section"><h2 class="section-heading">' + escapeHtmlText(serviceSection.sectionName) + '</h2><div class="business-list">' + rows + "</div></section>";
  }).join("");
  if (PILOT_MODE) {
    var pilotNote = '<div class="demo-footer-note service-footer-note">Valores informados pela loja. Este app não marca horário, não reserva e não cobra.</div>';
    return !isQuoteShop ? sectionsHtml + pilotNote
      : buildQuoteIntroHtml(business) + buildStoreProfileTopHtml(business) + sectionsHtml + buildWorkPhotosHtml(business) + buildStoreGoogleReviewsHtml(business) + buildStoreProfileBottomHtml(business) + pilotNote;
  }
  if (!isQuoteShop) {
    return sectionsHtml + '<div class="demo-footer-note service-footer-note">O horário e o valor final são combinados com ' + escapeHtmlText(business.businessName) +
      ' pelo WhatsApp. O Vitrine não mostra horário livre nem cobra nada: o pedido é só um recado.</div>';
  }
  return buildQuoteIntroHtml(business) + buildStoreProfileTopHtml(business) + sectionsHtml + buildWorkPhotosHtml(business) + buildStoreGoogleReviewsHtml(business) + buildStoreProfileBottomHtml(business) + buildStoreSocialLinksHtml(business) +
    '<div class="demo-footer-note service-footer-note">O valor e o prazo são combinados com ' + escapeHtmlText(business.businessName) +
    ' pelo WhatsApp, depois de olharem o caso. O Vitrine não promete preço nem prazo e não cobra nada: o pedido é só um recado.</div>';
}

/* Especialidades + como pedir (spec v1.1, 4.5: "Contato direto e instruções para solicitar atendimento"). */
function buildQuoteIntroHtml(business) {
  var hideHowToAsk = typeof PILOT_MODE !== "undefined" && PILOT_MODE;
  var specialties = listBusinessSpecialties(business);
  return '<section class="menu-section quote-intro"><h2 class="section-heading">' + escapeHtmlText(readQuoteWording(business).specialtiesHeading) + "</h2>" +
    (specialties.length ? '<ul class="specialty-chip-row" aria-label="Especialidades">' + specialties.map(function (specialty) {
      return '<li class="payment-chip specialty-chip">' + escapeHtmlText(specialty) + "</li>";
    }).join("") + "</ul>" : "") +
    (business.quoteInstructions && !hideHowToAsk ? '<p class="quote-instructions"><strong>Como pedir orçamento:</strong> ' + escapeHtmlText(business.quoteInstructions) + "</p>" : "") +
    "</section>";
}

/* Fotos de trabalhos: só as autorizadas. Na demonstração são desenhos, e a legenda diz isso. */
function buildWorkPhotosHtml(business) {
  var photos = listAuthorizedWorkPhotos(business);
  if (!photos.length) { return ""; }
  return '<section class="menu-section work-photos"><h2 class="section-heading">Trabalhos feitos</h2><ul class="work-photo-grid">' +
    photos.map(function (photo) {
      return '<li><button type="button" class="work-photo-button" data-work-photo="' + escapeHtmlText(photo.photoSlug) + '" aria-label="Ampliar: ' + escapeHtmlText(photo.caption) + '">' +
        '<img src="' + escapeHtmlText(photo.src) + '" alt="" loading="lazy" width="320" height="240"><span class="work-photo-caption">' + escapeHtmlText(photo.caption) + "</span></button></li>";
    }).join("") + '</ul><p class="photo-credits">' + escapeHtmlText(describeWorkPhotosCredit(business, photos)) + "</p></section>";
}

/* The big photo, with a counter and "Anterior"/"Próxima" (also ← →, and a swipe) so every work can be reached without closing the sheet. */
function openWorkPhotoSheet(photos, startIndex, opener) {
  var currentIndex = startIndex;
  var overlayElement = document.createElement("div");
  overlayElement.className = "sheet-overlay";
  overlayElement.innerHTML = '<div class="product-sheet work-photo-sheet" role="dialog" aria-modal="true" aria-labelledby="work-photo-title">' +
    '<div class="sheet-head"><h2 class="sheet-title" id="work-photo-title" tabindex="-1"></h2>' +
    '<button type="button" class="sheet-close-button" id="work-photo-close" aria-label="Fechar">✕</button></div>' +
    '<img class="work-photo-large" id="work-photo-image" alt="" width="640" height="480">' +
    '<div class="work-photo-nav"><button type="button" class="ghost-button" id="work-photo-prev">‹ Anterior</button><span class="muted-text" id="work-photo-count" aria-live="polite"></span>' +
    '<button type="button" class="ghost-button" id="work-photo-next">Próxima ›</button></div></div>';
  var closeSheet = wireSimpleSheet(overlayElement, "#work-photo-close", opener);
  var imageElement = overlayElement.querySelector("#work-photo-image");
  function showPhoto(newIndex) {
    currentIndex = (newIndex + photos.length) % photos.length;
    var photo = photos[currentIndex];
    overlayElement.querySelector("#work-photo-title").textContent = photo.caption;
    imageElement.src = photo.src;
    imageElement.alt = photo.caption + (photo.isDemoDrawing === false ? "" : " (desenho de demonstração)");
    overlayElement.querySelector("#work-photo-count").textContent = (currentIndex + 1) + " de " + photos.length;
  }
  var hasMany = photos.length > 1;
  overlayElement.querySelector(".work-photo-nav").hidden = !hasMany;
  overlayElement.querySelector("#work-photo-prev").addEventListener("click", function () { showPhoto(currentIndex - 1); });
  overlayElement.querySelector("#work-photo-next").addEventListener("click", function () { showPhoto(currentIndex + 1); });
  function onArrowKey(keyEvent) {
    if (!overlayElement.isConnected) { document.removeEventListener("keydown", onArrowKey); return; }
    if (hasMany && keyEvent.key === "ArrowLeft") { showPhoto(currentIndex - 1); }
    if (hasMany && keyEvent.key === "ArrowRight") { showPhoto(currentIndex + 1); }
  }
  document.addEventListener("keydown", onArrowKey);
  var touchStartX = null;
  imageElement.addEventListener("touchstart", function (touchEvent) { touchStartX = touchEvent.changedTouches[0].clientX; }, { passive: true });
  imageElement.addEventListener("touchend", function (touchEvent) {
    if (touchStartX === null || !hasMany) { return; }
    var deltaX = touchEvent.changedTouches[0].clientX - touchStartX;
    touchStartX = null;
    if (Math.abs(deltaX) > 40) { showPhoto(currentIndex + (deltaX < 0 ? 1 : -1)); }
  }, { passive: true });
  showPhoto(startIndex);
  overlayElement.querySelector("#work-photo-title").focus();
}

/* Opens a sheet and closes it on ✕, Esc or a tap outside, giving focus back to the button that opened it. */
function wireSimpleSheet(overlayElement, closeSelector, opener) {
  document.body.appendChild(overlayElement);
  document.body.classList.add("sheet-open");
  function closeSheet() {
    document.removeEventListener("keydown", onKeydown);
    overlayElement.remove();
    document.body.classList.remove("sheet-open");
    if (opener && opener.focus) { opener.focus(); }
  }
  function onKeydown(keyEvent) { if (keyEvent.key === "Escape") { closeSheet(); } }
  document.addEventListener("keydown", onKeydown);
  overlayElement.addEventListener("click", function (clickEvent) { if (clickEvent.target === overlayElement) { closeSheet(); } });
  overlayElement.querySelector(closeSelector).addEventListener("click", closeSheet);
  return closeSheet;
}

var SERVICE_REQUEST_ERROR_MESSAGES = {
  ERROR_REQUEST_NAME_MISSING: "Escreva seu nome.",
  ERROR_REQUEST_WHEN_MISSING: "Diga o dia e o horário que prefere, mesmo que seja um palpite.",
  ERROR_REQUEST_PROBLEM_MISSING: "Conte o que está acontecendo, do seu jeito."
};

function buildRealServiceContactNoticeHtml(business) {
  if (!resolveServiceWhatsappNumber(business, "").isRealShop) { return ""; }
  return '<p class="muted-text"><strong>Contato real:</strong> este é o WhatsApp de ' +
    escapeHtmlText(business.businessName) + '. Se você só está testando, use uma loja fictícia.</p>';
}

function buildServiceRequestFieldsHtml(business) {
  var nameField = '<div class="field-group"><label class="field-label" for="service-name">Seu nome</label><input id="service-name" class="field-input" maxlength="60" autocomplete="given-name"></div>';
  if (readServiceRequestKind(business) !== "quote") {
    return nameField +
      '<div class="field-group"><label class="field-label" for="service-when">Dia e horário que prefere</label><input id="service-when" class="field-input" maxlength="80" placeholder="Ex.: sexta de manhã"></div>' +
      '<div class="field-group"><label class="field-label" for="service-note">Observações (opcional)</label><input id="service-note" class="field-input" maxlength="200"></div>';
  }
  var wording = readQuoteWording(business);
  return nameField +
    '<div class="field-group"><label class="field-label" for="service-item">' + escapeHtmlText(readQuoteItemLabel(business)) + ' (opcional)</label><input id="service-item" class="field-input" maxlength="80" placeholder="' +
    escapeHtmlText(business.quoteItemPlaceholder || "") + '"></div>' +
    '<div class="field-group"><label class="field-label" for="service-problem">' + escapeHtmlText(wording.problemLabel) + '</label><textarea id="service-problem" class="field-input" rows="3" maxlength="300" placeholder="' + escapeHtmlText(wording.problemPlaceholder) + '"></textarea></div>' +
    '<div class="field-group"><label class="field-label" for="service-when">' + escapeHtmlText(wording.whenLabel) + ' (opcional)</label><input id="service-when" class="field-input" maxlength="80" placeholder="' + escapeHtmlText(wording.whenPlaceholder) + '"></div>';
}

function readServiceRequestFields(overlayElement) {
  function valueOf(selector) { var fieldElement = overlayElement.querySelector(selector); return fieldElement ? fieldElement.value : ""; }
  return {
    customerName: valueOf("#service-name"), preferredWhenText: valueOf("#service-when"), noteText: valueOf("#service-note"),
    itemText: valueOf("#service-item"), problemText: valueOf("#service-problem")
  };
}

function openServiceRequestSheet(business, service, opener) {
  if (typeof PILOT_MODE !== "undefined" && PILOT_MODE) { return; }
  var price = describeServicePrice(service);
  var isQuoteShop = readServiceRequestKind(business) === "quote";
  var leadText = isQuoteShop
    ? price.priceText + ". Você pede um orçamento e " + business.businessName + " responde pelo WhatsApp. Valor e prazo, só depois de olhar."
    : price.priceText + ". Você pede um horário e " + business.businessName + " responde pelo WhatsApp.";
  var overlayElement = document.createElement("div");
  overlayElement.className = "sheet-overlay";
  overlayElement.innerHTML = '<div class="product-sheet" role="dialog" aria-modal="true" aria-labelledby="service-title">' +
    '<div class="sheet-head"><h2 class="sheet-title" id="service-title" tabindex="-1">' + escapeHtmlText(service.serviceName) + "</h2>" +
    '<button type="button" class="sheet-close-button" id="service-close" aria-label="Fechar">✕</button></div>' +
    '<p class="muted-text">' + escapeHtmlText(leadText) + "</p>" + buildRealServiceContactNoticeHtml(business) + buildServiceRequestFieldsHtml(business) +
    '<p class="field-error-text error-visible" id="service-error" role="alert"></p>' +
    '<button type="button" class="primary-button" id="service-make" style="margin:0">Preparar mensagem</button>' +
    '<div id="service-result"></div></div>';
  wireSimpleSheet(overlayElement, "#service-close", opener);
  overlayElement.querySelector("#service-make").addEventListener("click", function () {
    var messageResult = buildServiceShopMessage(business, service, readServiceRequestFields(overlayElement), DEMO_CITY.cityName);
    var errorElement = overlayElement.querySelector("#service-error");
    if (messageResult.code !== "SUCCESS_MESSAGE_BUILT") {
      errorElement.textContent = SERVICE_REQUEST_ERROR_MESSAGES[messageResult.code] || "Não deu para preparar a mensagem.";
      return;
    }
    errorElement.textContent = "";
    var messageAsHtml = escapeHtmlText(messageResult.messageText).replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>");
    var demoNumber = typeof readStoredDemoWhatsappNumber === "function" ? readStoredDemoWhatsappNumber() : "";
    var numberResult = resolveServiceWhatsappNumber(business, demoNumber);
    var linkResult = numberResult.whatsappNumber ? buildWhatsappShareLink(numberResult.whatsappNumber, messageResult.messageText) : { code: "ERROR_NO_DEMO_NUMBER" };
    overlayElement.querySelector("#service-result").innerHTML = '<div class="whatsapp-bubble service-message-preview">' + messageAsHtml + "</div>" +
      (linkResult.code === "SUCCESS_LINK_BUILT"
        ? '<a class="primary-button whatsapp-send-button" href="' + escapeHtmlText(linkResult.linkUrl) + '" target="_blank" rel="noopener">' + (numberResult.isRealShop ? "Abrir WhatsApp " + (business.businessSlug === "rd-engenharia" ? "da " : "de ") + escapeHtmlText(business.businessName) : "Enviar no WhatsApp de teste") + "</a>"
        : '<p class="muted-text">Demonstração: o número de ' + escapeHtmlText(business.businessName) + " é fictício. No app real, aqui abre o WhatsApp de " + escapeHtmlText(business.businessName) + ".</p>") +
      '<button type="button" class="ghost-button" id="service-copy" style="margin:8px 0 0">Copiar mensagem</button>';
    overlayElement.querySelector("#service-copy").addEventListener("click", function () {
      var copyPromise = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(messageResult.messageText) : Promise.reject(new Error("no clipboard"));
      copyPromise.then(function () { showToastMessage("Mensagem copiada."); }, function () { showToastMessage("Não deu para copiar. Selecione o texto e copie."); });
    });
  });
  overlayElement.querySelector("#service-title").focus();
}

function wireServicePage(screenRootElement, business) {
  wireStoreProfile(screenRootElement, business);
  screenRootElement.querySelectorAll("[data-service-slug]").forEach(function (requestButton) {
    requestButton.addEventListener("click", function () {
      var service = findServiceBySlug(business, requestButton.getAttribute("data-service-slug"));
      if (service) { openServiceRequestSheet(business, service, requestButton); }
    });
  });
  var photos = listAuthorizedWorkPhotos(business);
  screenRootElement.querySelectorAll("[data-work-photo]").forEach(function (photoButton) {
    photoButton.addEventListener("click", function () {
      var photoIndex = photos.findIndex(function (candidate) { return candidate.photoSlug === photoButton.getAttribute("data-work-photo"); });
      if (photoIndex >= 0) { openWorkPhotoSheet(photos, photoIndex, photoButton); }
    });
  });
}
