"use strict";
/* "Aparência da loja" (#/aparencia), a tab of the owner panel: the effects gallery with a small preview of each effect, the
   "recomendado para" tag and an on/off switch. Logic in store_effect_picker_logic.js; the store page reads the same shop
   object, so a change shows at once in "Ver a loja". Demo only: it lasts until the page reloads. Previews are drawn with
   the shop's own photos (or emoji) and stand still with reduced motion. */

function listStoreLookPictures(business) {
  var heroSlides = typeof listStoreHeroSlides === "function" ? listStoreHeroSlides(business) : [];
  var pictures = heroSlides.map(function (slide) { return { photoSrc: slide.photoSrc, emoji: "" }; });
  (business.menuSections || []).forEach(function (menuSection) {
    (menuSection.products || []).forEach(function (menuProduct) { pictures.push({ photoSrc: "", emoji: menuProduct.productEmoji || "🍽️" }); });
  });
  return pictures.length > 0 ? pictures : [{ photoSrc: "", emoji: "🛍️" }];
}

function buildStoreLookPictureHtml(picture, extraClassName) {
  var className = "look-pic" + (extraClassName ? " " + extraClassName : "");
  if (picture.photoSrc) { return '<span class="' + className + '" style="background-image:url(\'' + escapeHtmlText(picture.photoSrc) + '\')"></span>'; }
  return '<span class="' + className + ' look-pic-emoji">' + escapeHtmlText(picture.emoji) + "</span>";
}

function buildStoreLookPreviewHtml(effectName, business) {
  var pictures = listStoreLookPictures(business);
  var pick = function (index) { return pictures[index % pictures.length]; };
  var inner = "";
  if (effectName === "suave" || effectName === "cortina") {
    inner = buildStoreLookPictureHtml(pick(0), "look-pic-under") + buildStoreLookPictureHtml(pick(1), "look-pic-over");
  } else if (effectName === "prateleira") {
    inner = '<span class="look-shelf">' + [0, 1, 2].map(function (index) { return buildStoreLookPictureHtml(pick(index), "look-shelf-item"); }).join("") + "</span>";
  } else if (effectName === "video") {
    inner = buildStoreLookPictureHtml(pick(0), "look-pic-full") + '<span class="look-play"></span><span class="look-progress"><span></span></span>';
  } else if (effectName === "story") {
    inner = '<span class="look-story">' + buildStoreLookPictureHtml(pick(0), "look-story-pic") + '<span class="look-story-name">' + escapeHtmlText(business.businessName) + "</span></span>";
  } else if (effectName === "natal") {
    inner = '<span class="look-mini-head"><span class="season-garland-wire">' + buildSeasonBulbsHtml(7) + '</span><span class="look-mini-title">' + escapeHtmlText(business.businessName) + "</span></span>";
  }
  return '<span class="look-preview look-preview-' + escapeHtmlText(effectName) + '" aria-hidden="true">' + inner + "</span>";
}

function buildSeasonBulbsHtml(bulbCount) {
  var bulbs = "";
  for (var bulbIndex = 0; bulbIndex < bulbCount; bulbIndex += 1) { bulbs += '<i class="season-bulb" style="--bulb-index:' + bulbIndex + '"></i>'; }
  return bulbs;
}

function buildStoreLookCardHtml(item, business) {
  var inputId = "look-" + item.effectName;
  var lockedAttribute = item.planLock.isLocked ? " disabled" : "";
  var control = item.isCover ?
    '<input type="radio" name="look-cover" id="' + inputId + '" value="' + escapeHtmlText(item.effectName) + '"' + (item.isOn ? " checked" : "") + lockedAttribute + ">" :
    '<input type="checkbox" role="switch" id="' + inputId + '" data-look-extra="' + escapeHtmlText(item.effectName) + '"' + (item.isOn ? " checked" : "") + lockedAttribute + ">";
  var stateText = item.planLock.isLocked ? "🔒 " + item.planLock.neededPlanLabel : item.isCover ? (item.isOn ? "Escolhida" : "Escolher") : (item.isOn ? "Ligado" : "Desligado");
  var noteHtml = item.readiness.missingNote ?
    '<span class="look-note' + (item.readiness.isReady ? "" : " look-note-missing") + '">' + escapeHtmlText(item.readiness.missingNote) + "</span>" : "";
  var lockHtml = item.planLock.isLocked ? '<span class="look-note look-note-lock">' + escapeHtmlText(item.planLock.reasonText) + "</span>" : "";
  var seasonHtml = item.seasonLabel ? '<span class="look-tag look-tag-season">Só em ' + escapeHtmlText(item.seasonLabel) + "</span>" : "";
  return '<label class="look-card' + (item.isOn ? " is-on" : "") + (item.planLock.isLocked ? " is-locked" : "") + '" for="' + inputId + '">' + buildStoreLookPreviewHtml(item.effectName, business) +
    '<span class="look-card-body"><span class="look-card-title">' + escapeHtmlText(item.effectLabel) + "</span>" +
    (item.suggestionLabel ? '<span class="look-tag">' + escapeHtmlText(item.suggestionLabel) + "</span>" : "") + seasonHtml +
    '<span class="look-hint">' + escapeHtmlText(item.effectHint) + "</span>" + lockHtml + (item.planLock.isLocked ? "" : noteHtml) + "</span>" +
    '<span class="look-control">' + control + '<span class="look-state">' + stateText + "</span></span></label>";
}

function readStoreLookShopFacts(business) {
  return {
    heroPlanAllows: typeof isStoreHeroPlan === "function" && isStoreHeroPlan(resolveMerchantPlan(business).planName),
    heroPhotoCount: typeof listStoreHeroSlides === "function" ? listStoreHeroSlides(business).length : 0,
    showcaseCount: listShowcaseProducts(business).length, hasVideo: Boolean(business.productVideo)
  };
}

function renderStoreLookScreen(screenRootElement, routeBusinessSlug) {
  var business = DEMO_FOOD_BUSINESSES.filter(function (foodBusiness) { return foodBusiness.businessSlug === routeBusinessSlug; })[0] || findDemoBusinessBySlug(MERCHANT_PANEL_BUSINESS_SLUG) || DEMO_FOOD_BUSINESSES[0];
  MERCHANT_PANEL_BUSINESS_SLUG = business.businessSlug;
  var today = new Date();
  var gallery = buildStoreEffectGallery(business, today, readStoreLookShopFacts(business));
  var businessOptions = DEMO_FOOD_BUSINESSES.map(function (foodBusiness) {
    return '<option value="' + escapeHtmlText(foodBusiness.businessSlug) + '"' + (foodBusiness.businessSlug === business.businessSlug ? " selected" : "") + ">" + escapeHtmlText(foodBusiness.businessName) + "</option>";
  }).join("");
  var planOptionsHtml = STORE_EFFECT_PLAN_ORDER.map(function (planName) {
    return '<option value="' + planName + '"' + (planName === business.merchantPlan ? " selected" : "") + ">" + STORE_EFFECT_PLAN_LABELS[planName] + "</option>";
  }).join("");
  var counter = gallery.planCounter;
  var counterText = !counter ? gallery.onCount + " extras ligados" :
    counter.extrasLimit === null ? "Plano " + counter.planLabel + ": todos os efeitos liberados" :
    counter.extrasLimit === 0 ? "Plano " + counter.planLabel + ": só a capa suave (os extras vêm no Plus)" :
    counter.countedOn + " de " + counter.extrasLimit + " extras no " + counter.planLabel;
  var groupsHtml = gallery.groups.map(function (group) {
    return '<section class="look-group" aria-labelledby="look-group-' + group.groupName + '"><h2 class="section-heading" id="look-group-' + group.groupName + '">' + escapeHtmlText(group.groupTitle) + "</h2>" +
      '<p class="muted-text look-group-note">' + escapeHtmlText(group.groupNote) + "</p>" +
      (group.groupName === "cover" ? '<div class="look-list" role="radiogroup" aria-labelledby="look-group-cover">' : '<div class="look-list">') +
      group.items.map(function (item) { return buildStoreLookCardHtml(item, business); }).join("") + "</div></section>";
  }).join("");
  screenRootElement.innerHTML = '<div class="screen-header"><a class="back-button" href="#/" aria-label="Voltar">←</a><h1 class="screen-title">Aparência da loja</h1></div>' +
    buildOwnerAreaTabsHtml("look", business.businessSlug) +
    '<div class="field-group"><label class="field-label" for="look-business-select">Comércio (exemplo)</label><select id="look-business-select" class="field-select">' + businessOptions + "</select></div>" +
    '<div class="field-group"><label class="field-label" for="look-plan-select">Ver como plano (simulação)</label><select id="look-plan-select" class="field-select">' + planOptionsHtml + "</select></div>" +
    '<p class="look-counter" aria-live="polite"><strong>' + escapeHtmlText(counterText) + "</strong>. O que você ligar aqui aparece na página da loja só neste navegador e só até recarregar. Datas comemorativas ficam à parte: não entram na conta do plano." +
      (typeof SEASON_GARLAND_ON_STORE_PAGE !== "undefined" && SEASON_GARLAND_ON_STORE_PAGE ? "" : " Por enquanto o enfeite de Natal não aparece na página da loja.") + "</p>" +
    groupsHtml +
    '<div class="look-actions"><a class="primary-button" href="#/loja/' + escapeHtmlText(business.businessSlug) + '">Ver prévia neste navegador</a></div>' +
    '<div class="demo-footer-note">Simulação: as escolhas valem só até recarregar a página e não chegam aos clientes.</div>';
  wireStoreLookScreen(screenRootElement);
  if (typeof watchCityMonthChange === "function") { watchCityMonthChange(function () { redrawStoreLookInPlace(screenRootElement); }); }
}

/* The controls of the screen in tab order. A control is named by its id or, for the permanent links without one (back,
   owner tabs, "Ver a loja"), by what it is: tag, address and text. */
function listStoreLookControls(screenRootElement) {
  return Array.from(screenRootElement.querySelectorAll("a[href], button, input, select, textarea")).filter(function (element) { return !element.disabled; });
}

function readStoreLookControlKey(element) {
  return element.id ? "#" + element.id : [element.tagName, element.getAttribute("href") || "", element.textContent.trim()].join("|");
}

/* Where focus goes after a redraw: the same control; if it is gone, the next one that survived, else the one before. */
function pickStoreLookFocusKey(oldKeys, focusedIndex, newKeys) {
  if (focusedIndex < 0) { return ""; }
  var candidates = oldKeys.slice(focusedIndex).concat(oldKeys.slice(0, focusedIndex).reverse());
  return candidates.find(function (key) { return newKeys.indexOf(key) !== -1; }) || "";
}

/* The month turned with the screen open: draw it again and keep the reader where they were. */
function redrawStoreLookInPlace(screenRootElement) {
  var scrollElement = readAppScrollRoot();
  var keptScrollY = scrollElement ? scrollElement.scrollTop : window.scrollY;
  var focusedElement = document.activeElement;
  var oldControls = listStoreLookControls(screenRootElement);
  var focusedIndex = oldControls.indexOf(focusedElement);
  var oldKeys = oldControls.map(readStoreLookControlKey);
  var isHeadingFocused = Boolean(focusedElement) && focusedElement.tagName === "H1" && screenRootElement.contains(focusedElement);
  renderStoreLookScreen(screenRootElement);
  if (scrollElement) { scrollElement.scrollTop = keptScrollY; } else { window.scrollTo(0, keptScrollY); }
  if (isHeadingFocused) { focusScreenHeading(screenRootElement); return; }
  var newControls = listStoreLookControls(screenRootElement);
  var newKeys = newControls.map(readStoreLookControlKey);
  var targetKey = pickStoreLookFocusKey(oldKeys, focusedIndex, newKeys);
  if (targetKey) { newControls[newKeys.indexOf(targetKey)].focus({ preventScroll: true }); }
}

function applyStoreLookChange(screenRootElement, changeResult, toastText) {
  if (changeResult.code !== "SUCCESS_EFFECT_UPDATED") {
    showToastMessage(changeResult.code === "ERROR_PLAN_LIMIT_REACHED" ? "O plano já está com " + changeResult.extrasLimit + " extras ligados. Desligue um antes." :
      changeResult.code === "ERROR_PLAN_LOCKED" ? "Esse efeito vem em outro plano." : "Não deu para mudar esse efeito.");
    renderStoreLookScreen(screenRootElement); return;
  }
  replaceDemoFoodBusiness(changeResult.business);
  var keptScrollY = window.scrollY;
  renderStoreLookScreen(screenRootElement);
  window.scrollTo(0, keptScrollY);
  showToastMessage(toastText);
}

function wireStoreLookScreen(screenRootElement) {
  document.getElementById("look-business-select").addEventListener("change", function (changeEvent) {
    MERCHANT_PANEL_BUSINESS_SLUG = changeEvent.target.value;
    /* the chosen store goes into the address (no new history entry), so a reload keeps it */
    window.history.replaceState(null, "", "#/aparencia/" + encodeURIComponent(changeEvent.target.value));
    renderStoreLookScreen(screenRootElement, changeEvent.target.value);
  });
  document.getElementById("look-plan-select").addEventListener("change", function (changeEvent) {
    var switchResult = setMerchantPlanInBusiness(findDemoBusinessBySlug(MERCHANT_PANEL_BUSINESS_SLUG), changeEvent.target.value);
    if (switchResult.code !== "SUCCESS_PLAN_UPDATED") { showToastMessage("Não deu para trocar o plano."); return; }
    replaceDemoFoodBusiness(switchResult.business);
    renderStoreLookScreen(screenRootElement);
    showToastMessage("Pronto: a loja agora aparece como plano " + MERCHANT_PLAN_LABELS[changeEvent.target.value] + ".");
  });
  screenRootElement.querySelectorAll('input[name="look-cover"]').forEach(function (coverInput) {
    coverInput.addEventListener("change", function () {
      var effectLabel = STORE_EFFECT_CATALOG[coverInput.value].effectLabel;
      applyStoreLookChange(screenRootElement, setStoreCoverEffectInBusiness(findDemoBusinessBySlug(MERCHANT_PANEL_BUSINESS_SLUG), coverInput.value), "Pronto: a capa agora usa \"" + effectLabel + "\".");
    });
  });
  screenRootElement.querySelectorAll("[data-look-extra]").forEach(function (extraInput) {
    extraInput.addEventListener("change", function () {
      var effectName = extraInput.getAttribute("data-look-extra");
      var effectLabel = STORE_EFFECT_CATALOG[effectName].effectLabel;
      /* The season is judged at the moment of the click: the screen may have been drawn before the month turned. */
      var changeResult = setStoreExtraEffectInBusiness(findDemoBusinessBySlug(MERCHANT_PANEL_BUSINESS_SLUG), effectName, extraInput.checked, new Date());
      applyStoreLookChange(screenRootElement, changeResult, extraInput.checked ? "Pronto: \"" + effectLabel + "\" aparece na loja, só neste navegador." : "Pronto: \"" + effectLabel + "\" saiu da loja, só neste navegador e só até recarregar.");
    });
  });
}
