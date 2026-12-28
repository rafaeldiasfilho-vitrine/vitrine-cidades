"use strict";
/* #/cadastrar-loja: the merchant's way in (14/12). Form -> #/meu-cadastro (em análise, aprovado with first steps, or recusado).
   The prototype has no server: the request is saved on this device and the city manager decides in #/gestor. */

/* Set after an assisted signup so #/gestor can say it arrived and jump to the queue. */
var MANAGER_SIGNUP_JUST_SENT = "";
var STORE_SIGNUP_ERROR_MESSAGES = {
  ERROR_SIGNUP_NAME_MISSING: { fieldId: "signup-name", text: "Escreva o nome do comércio." },
  ERROR_SIGNUP_CATEGORY_MISSING: { fieldId: "signup-category", text: "Escolha o tipo de comércio." },
  ERROR_SIGNUP_ADDRESS_MISSING: { fieldId: "signup-address", text: "Escreva o endereço, com rua e número." },
  ERROR_SIGNUP_WHATSAPP_INVALID: { fieldId: "signup-whatsapp", text: "Escreva o WhatsApp com DDD, por exemplo (17) 99999-9999." },
  ERROR_SIGNUP_NO_OPEN_DAY: { fieldId: "signup-days", text: "Marque pelo menos um dia em que a loja abre." },
  ERROR_SIGNUP_HOURS_INVALID: { fieldId: "signup-opens", text: "Confira o horário: escreva assim 18:00, e abertura diferente do fechamento." },
  ERROR_SIGNUP_NO_HANDOFF: { fieldId: "signup-delivery", text: "Marque entrega, retirada ou as duas." },
  ERROR_SIGNUP_OWNER_MISSING: { fieldId: "signup-owner", text: "Escreva o seu nome." },
  ERROR_SIGNUP_ROLE_MISSING: { fieldId: "signup-role", text: "Diga qual é a sua ligação com o comércio." },
  ERROR_SIGNUP_TERMS_NOT_ACCEPTED: { fieldId: "signup-terms", text: "Marque que leu e concorda para enviar o cadastro." },
  ERROR_SIGNUP_ALREADY_PENDING: { fieldId: "signup-name", text: "Já existe um cadastro com esse nome esperando conferência." }
};
var STORE_SIGNUP_DAY_LABELS = { mon: "Seg", tue: "Ter", wed: "Qua", thu: "Qui", fri: "Sex", sat: "Sáb", sun: "Dom" };

function buildSignupDayChecksHtml(prefill) {
  return STORE_SIGNUP_WEEKDAY_KEYS.map(function (dayKey) {
    var isChecked = prefill ? prefill.openDays.indexOf(dayKey) !== -1 : dayKey !== "sun";
    return '<label class="signup-day-option"><input type="checkbox" name="signup-day" value="' + dayKey + '"' + (isChecked ? " checked" : "") + "> " + STORE_SIGNUP_DAY_LABELS[dayKey] + "</label>";
  }).join("");
}

/* prefill: the refused request, so the merchant corrects instead of typing everything again (the terms are asked again). */
function buildStoreSignupFormHtml(prefill) {
  var saved = prefill || {};
  var categoryOptions = '<option value="">Escolha...</option>' + DEMO_CATEGORIES.map(function (category) {
    return '<option value="' + escapeHtmlText(category.categorySlug) + '"' + (saved.categorySlug === category.categorySlug ? " selected" : "") + '>' + escapeHtmlText(category.categoryEmoji + " " + category.categoryName) + "</option>";
  }).join("");
  var roleOptions = STORE_SIGNUP_ROLE_OPTIONS.map(function (roleText, roleIndex) {
    return '<label class="addon-option"><input type="radio" name="signup-role" value="' + escapeHtmlText(roleText) + '"' + ((saved.roleText ? saved.roleText === roleText : roleIndex === 0) ? " checked" : "") + "> " + escapeHtmlText(roleText) + "</label>";
  }).join("");
  return '<form id="store-signup-form" novalidate>' +
    '<div class="field-group"><label class="field-label" for="signup-name">Nome do comércio</label><input id="signup-name" class="field-input" maxlength="60" autocomplete="organization" value="' + escapeHtmlText(saved.businessName || "") + '"></div>' +
    '<div class="field-group"><label class="field-label" for="signup-category">Tipo</label><select id="signup-category" class="field-select">' + categoryOptions + "</select></div>" +
    '<div class="field-group"><label class="field-label" for="signup-address">Endereço</label><input id="signup-address" class="field-input" maxlength="100" autocomplete="street-address" placeholder="Rua, número, bairro" value="' + escapeHtmlText(saved.addressLine || "") + '"></div>' +
    '<div class="field-group"><label class="field-label" for="signup-whatsapp">WhatsApp da loja</label><input id="signup-whatsapp" class="field-input" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="(17) 99999-9999" value="' + escapeHtmlText(saved.whatsappNumber ? formatSignupWhatsappNumber(saved.whatsappNumber) : "") + '"></div>' +
    '<fieldset class="field-group signup-fieldset" id="signup-days"><legend class="field-label">Dias em que abre</legend><div class="signup-days-row">' + buildSignupDayChecksHtml(prefill) + "</div></fieldset>" +
    '<div class="field-group"><span class="field-label">Horário nesses dias</span><div class="preview-product-pair">' +
    '<input id="signup-opens" class="field-input" ' + buildBrazilTimeInputAttributes() + ' value="' + escapeHtmlText(saved.opensAt || "08:00") + '" aria-label="Abre às">' +
    '<input id="signup-closes" class="field-input" ' + buildBrazilTimeInputAttributes() + ' value="' + escapeHtmlText(saved.closesAt || "18:00") + '" aria-label="Fecha às"></div>' +
    '<p class="muted-text">Horários diferentes por dia você acerta depois, no painel.</p></div>' +
    '<fieldset class="field-group signup-fieldset"><legend class="field-label">Como o cliente recebe</legend>' +
    '<label class="addon-option"><input type="checkbox" id="signup-delivery"' + (saved.deliveryAvailable ? " checked" : "") + '> Faço entrega</label>' +
    '<label class="addon-option"><input type="checkbox" id="signup-pickup"' + (prefill && !saved.pickupAvailable ? "" : " checked") + '> Cliente retira na loja</label></fieldset>' +
    '<div class="field-group"><label class="field-label" for="signup-owner">Seu nome</label><input id="signup-owner" class="field-input" maxlength="80" autocomplete="name" value="' + escapeHtmlText(saved.ownerName || "") + '"></div>' +
    '<fieldset class="field-group signup-fieldset" id="signup-role"><legend class="field-label">Sua ligação com o comércio</legend>' + roleOptions + "</fieldset>" +
    '<div class="field-group"><label class="addon-option signup-terms"><input type="checkbox" id="signup-terms"> <span>Li e concordo que a Vitrine mostre os dados acima na página da loja e que o gestor da cidade confira o cadastro. Não há comissão nem cobrança por pedido. <a class="signup-inline-link" href="#/privacidade" target="_blank" rel="noopener">Termos e privacidade</a></span></label></div>' +
    '<div class="field-error-text" id="signup-error" role="alert" style="margin:0 16px 10px"></div>' +
    '<div class="field-group"><button type="submit" class="primary-button" style="margin:0">Enviar cadastro</button></div></form>';
}

function readStoreSignupForm() {
  function readTimeField(fieldId) {
    var fieldElement = document.getElementById(fieldId);
    return parseBrazilTimeText(fieldElement.value).timeValue || fieldElement.value.trim();
  }
  var checkedRole = document.querySelector("input[name=signup-role]:checked");
  return {
    businessName: document.getElementById("signup-name").value, categorySlug: document.getElementById("signup-category").value,
    addressLine: document.getElementById("signup-address").value, whatsappText: document.getElementById("signup-whatsapp").value,
    openDays: Array.prototype.map.call(document.querySelectorAll("input[name=signup-day]:checked"), function (dayInput) { return dayInput.value; }),
    opensAt: readTimeField("signup-opens"), closesAt: readTimeField("signup-closes"),
    deliveryAvailable: document.getElementById("signup-delivery").checked, pickupAvailable: document.getElementById("signup-pickup").checked,
    ownerName: document.getElementById("signup-owner").value, roleText: checkedRole ? checkedRole.value : "", acceptsTerms: document.getElementById("signup-terms").checked
  };
}

/* The message sits right under the field that needs fixing and the screen scrolls to it (Dona Lurdes 14/12: at the
   bottom of a long form the error was out of sight on a phone). */
function placeSignupErrorAtField(errorElement, fieldElement) {
  var groupElement = fieldElement && fieldElement.closest ? fieldElement.closest(".field-group") : null;
  document.querySelectorAll("#store-signup-form [aria-invalid]").forEach(function (invalidElement) { invalidElement.removeAttribute("aria-invalid"); invalidElement.removeAttribute("aria-describedby"); });
  if (groupElement) { groupElement.insertAdjacentElement("afterend", errorElement); }
  errorElement.classList.add("error-visible");
  errorElement.scrollIntoView({ block: "center", behavior: readPrefersReducedMotion() ? "auto" : "smooth" });
  var focusTarget = fieldElement && fieldElement.querySelector ? fieldElement.querySelector("input") || fieldElement : fieldElement;
  if (focusTarget && focusTarget.focus) { focusTarget.setAttribute("aria-invalid", "true"); focusTarget.setAttribute("aria-describedby", "signup-error"); focusTarget.focus({ preventScroll: true }); }
}

function showStoreSignupError(resultCode, result) {
  var errorElement = document.getElementById("signup-error");
  if (resultCode === "ERROR_SIGNUP_STORE_ALREADY_LISTED") {
    errorElement.innerHTML = escapeHtmlText(result.businessName) + ' já está na vitrine. <a class="signup-inline-link" href="#/loja/' + escapeHtmlText(result.businessSlug) + '">Abra a loja</a> e toque em “É o dono?” para assumir o perfil.';
    placeSignupErrorAtField(errorElement, document.getElementById("signup-name"));
    return;
  }
  var errorInfo = STORE_SIGNUP_ERROR_MESSAGES[resultCode] || { fieldId: "signup-name", text: "Não foi possível enviar o cadastro." };
  errorElement.textContent = errorInfo.text;
  placeSignupErrorAtField(errorElement, document.getElementById(errorInfo.fieldId));
}

function renderStoreSignupScreen(screenRootElement) {
  var session = loadActiveLoginSession();
  var isAssisted = Boolean(session && session.roleKey === "manager");
  var latestSignup = isAssisted ? null : findLatestSignupOnDevice(loadStoreSignups());
  if (latestSignup && latestSignup.statusKey === "pending") { window.location.hash = "#/meu-cadastro"; return; }
  var prefillSignup = latestSignup && latestSignup.statusKey === "rejected" && describeSignupNextStep(latestSignup.rejectReasonKey).nextStepKey === "resend" ? latestSignup : null;
  screenRootElement.innerHTML = '<div class="screen-header"><a class="back-button" href="#/seu-comercio" aria-label="Voltar">←</a><h1 class="screen-title">Cadastrar minha loja</h1></div>' +
    '<p class="muted-text" style="margin:0 16px 14px">Leva uns 2 minutos. O gestor da cidade confere o cadastro antes de a loja aparecer. Sem comissão, e o cliente paga direto a você.</p>' +
    (prefillSignup ? '<p class="signup-resend-note" role="status">Os dados do envio anterior estão preenchidos. Corrija o que o gestor apontou e confirme os termos de novo.</p>' : "") +
    (isAssisted ? '<p class="signup-resend-note" role="status"><strong>Cadastro assistido.</strong> Preencha com o comerciante ao lado e peça para ele ler e aceitar os termos. O cadastro entra na fila com o seu nome e é aprovado como qualquer outro.</p>' : "") +
    (typeof canShowLocalProfile === "function" && canShowLocalProfile() ? '<p class="signup-resend-note"><a id="universal" href="cadastro.html">Cadastro e edição por atividade • simulação local</a><br>Use dados fictícios. Aprovação simulada, sem envio ao gestor.</p><h2 class="section-heading">Cadastro anterior</h2>' : '') +
    buildStoreSignupFormHtml(prefillSignup) +
    '<div class="demo-footer-note">Demonstração: o cadastro fica só neste aparelho. Na versão de verdade ele chega ao gestor da cidade.</div>';
  if (prefillSignup && prefillSignup.weeklyHours) {
    document.querySelectorAll('input[name="signup-day"],#signup-opens,#signup-closes').forEach(function (el) {el.disabled = true;});
    document.getElementById("signup-days").insertAdjacentHTML("beforebegin","<p>Reenvio preserva todos os turnos anteriores. Os campos antigos mostram apenas a primeira faixa.</p>");
  }
  document.getElementById("store-signup-form").addEventListener("submit", function (submitEvent) {
    submitEvent.preventDefault();
    var formData = readStoreSignupForm();
    if (prefillSignup && prefillSignup.weeklyHours) { formData.weeklyHours = prefillSignup.weeklyHours; }
    var result = submitStoreSignup(formData, isAssisted ? "gestor da cidade" : "");
    if (result.code !== "SUCCESS_SIGNUP_SAVED") { showStoreSignupError(result.code, result); return; }
    if (isAssisted) { MANAGER_SIGNUP_JUST_SENT = result.signup.businessName; }
    window.location.hash = isAssisted ? "#/gestor" : "#/meu-cadastro";
  });
}
