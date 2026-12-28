"use strict";
/* "Dados e horário" tab of #/editar-loja: address, WhatsApp, hours of each day, delivery, fee, prep time and payment. */

var OWN_DAY_LABELS = { mon: "Segunda", tue: "Terça", wed: "Quarta", thu: "Quinta", fri: "Sexta", sat: "Sábado", sun: "Domingo" };
var OWN_DETAILS_ERROR_MESSAGES = {
  ERROR_DETAILS_ADDRESS_MISSING: ["own-address", "Escreva o endereço, com rua e número."],
  ERROR_DETAILS_WHATSAPP_INVALID: ["own-whatsapp", "Escreva o WhatsApp com DDD, por exemplo (17) 99999-9999."],
  ERROR_DETAILS_HOURS_INVALID: ["own-hours", "Confira o horário: escreva assim 18:00, e abertura diferente do fechamento."],
  ERROR_DETAILS_NO_OPEN_DAY: ["own-hours", "Marque pelo menos um dia em que a loja abre."],
  ERROR_DETAILS_NO_HANDOFF: ["own-delivery", "Marque entrega, retirada ou as duas."],
  ERROR_DETAILS_FEE_INVALID: ["own-fee", "Escreva a taxa assim: 5,00. Deixe vazio para combinar no WhatsApp."],
  ERROR_DETAILS_PREP_INVALID: ["own-prep", "Escreva o tempo de preparo em minutos, de 5 a 180."],
  ERROR_DETAILS_NO_PAYMENT: ["own-payments", "Marque pelo menos uma forma de pagamento."]
};

function buildOwnDayRowHtml(dayKey, store) {
  var turn = (store.weeklyHours[dayKey] || [])[0];
  return '<div class="own-day-row"><label class="own-day-name"><input type="checkbox" data-own-day="' + dayKey + '"' + (turn ? " checked" : "") + "> " + OWN_DAY_LABELS[dayKey] + "</label>" +
    '<input class="field-input" ' + buildBrazilTimeInputAttributes() + ' data-own-opens="' + dayKey + '" value="' + (turn ? turn[0] : "08:00") + '" aria-label="' + OWN_DAY_LABELS[dayKey] + ': abre às">' +
    '<input class="field-input" ' + buildBrazilTimeInputAttributes() + ' data-own-closes="' + dayKey + '" value="' + (turn ? turn[1] : "18:00") + '" aria-label="' + OWN_DAY_LABELS[dayKey] + ': fecha às"></div>' +
    ((store.weeklyHours[dayKey] || []).length > 1 ? '<p>Turnos adicionais preservados enquanto o dia estiver ativo • ' +
      escapeHtmlText(store.weeklyHours[dayKey].slice(1).map(function (p) {return p.join(" – ");}).join(", ")) + '</p>' : '');
}

function buildOwnDetailsFormHtml(store) {
  var paymentChecks = OWN_STORE_PAYMENT_OPTIONS.map(function (option) {
    return '<label class="addon-option"><input type="checkbox" name="own-payment" value="' + escapeHtmlText(option) + '"' + (store.paymentMethods.indexOf(option) !== -1 ? " checked" : "") + "> " + escapeHtmlText(option) + "</label>";
  }).join("");
  var feeText = store.deliveryFeeCents === null ? "" : (store.deliveryFeeCents / 100).toFixed(2).replace(".", ",");
  return '<form id="own-details-form" novalidate>' +
    '<div class="field-group"><label class="field-label" for="own-description">Frase curta sobre a loja (opcional)</label><input id="own-description" class="field-input" maxlength="80" value="' + escapeHtmlText(store.shortDescription) + '"></div>' +
    '<div class="field-group"><label class="field-label" for="own-address">Endereço</label><input id="own-address" class="field-input" maxlength="100" value="' + escapeHtmlText(store.addressLine) + '"></div>' +
    '<div class="field-group"><label class="field-label" for="own-whatsapp">WhatsApp da loja</label><input id="own-whatsapp" class="field-input" inputmode="tel" maxlength="20" value="' + escapeHtmlText(formatSignupWhatsappNumber(store.whatsappNumber)) + '"></div>' +
    '<fieldset class="field-group signup-fieldset" id="own-hours"><legend class="field-label">Horário de cada dia (desmarque o dia fechado)</legend>' + OWN_STORE_DAY_KEYS.map(function (dayKey) { return buildOwnDayRowHtml(dayKey, store); }).join("") + "</fieldset>" +
    '<fieldset class="field-group signup-fieldset" id="own-delivery"><legend class="field-label">Como o cliente recebe</legend>' +
    '<label class="addon-option"><input type="checkbox" id="own-delivery-check"' + (store.deliveryAvailable ? " checked" : "") + "> Faço entrega</label>" +
    '<label class="addon-option"><input type="checkbox" id="own-pickup-check"' + (store.pickupAvailable ? " checked" : "") + "> Cliente retira na loja</label></fieldset>" +
    '<div class="field-group"><label class="field-label" for="own-fee">Taxa de entrega (R$), vazio = combinar no WhatsApp</label><input id="own-fee" class="field-input" inputmode="decimal" value="' + feeText + '"></div>' +
    '<div class="field-group"><label class="field-label" for="own-prep">Tempo médio de preparo (minutos)</label><input id="own-prep" class="field-input" inputmode="numeric" maxlength="3" value="' + store.avgPrepMinutes + '"></div>' +
    '<fieldset class="field-group signup-fieldset" id="own-payments"><legend class="field-label">Como o cliente paga (direto com você)</legend>' + paymentChecks + "</fieldset>" +
    '<div class="field-error-text" id="own-details-error" role="alert" style="margin:0 16px 10px"></div>' +
    '<div class="field-group"><button type="submit" class="primary-button" style="margin:0">Salvar dados</button></div></form>';
}

function readOwnDetailsForm() {
  var days = {};
  OWN_STORE_DAY_KEYS.forEach(function (dayKey) {
    function readTime(selector) { var field = document.querySelector(selector); return parseBrazilTimeText(field.value).timeValue || field.value.trim(); }
    days[dayKey] = { isOpen: document.querySelector('[data-own-day="' + dayKey + '"]').checked, opensAt: readTime('[data-own-opens="' + dayKey + '"]'), closesAt: readTime('[data-own-closes="' + dayKey + '"]') };
  });
  return { shortDescription: document.getElementById("own-description").value, addressLine: document.getElementById("own-address").value, whatsappText: document.getElementById("own-whatsapp").value,
    days: days, deliveryAvailable: document.getElementById("own-delivery-check").checked, pickupAvailable: document.getElementById("own-pickup-check").checked,
    deliveryFeeText: document.getElementById("own-fee").value, avgPrepMinutes: document.getElementById("own-prep").value,
    paymentMethods: Array.prototype.map.call(document.querySelectorAll("input[name=own-payment]:checked"), function (box) { return box.value; }) };
}

function wireOwnDetailsForm(screenRootElement, store, rerender) {
  document.getElementById("own-details-form").addEventListener("submit", function (submitEvent) {
    submitEvent.preventDefault();
    var result = updateOwnStoreDetails(store, readOwnDetailsForm());
    var errorElement = document.getElementById("own-details-error");
    if (result.code !== "SUCCESS_DETAILS_SAVED") {
      var info = OWN_DETAILS_ERROR_MESSAGES[result.code] || ["own-address", "Confira os dados."];
      errorElement.textContent = info[1];
      errorElement.classList.add("error-visible");
      var fieldElement = document.getElementById(info[0]);
      var focusTarget = fieldElement.querySelector ? fieldElement.querySelector("input") || fieldElement : fieldElement;
      focusTarget.setAttribute("aria-invalid", "true");
      fieldElement.closest(".field-group").insertAdjacentElement("afterend", errorElement);
      errorElement.scrollIntoView({ block: "center", behavior: readPrefersReducedMotion() ? "auto" : "smooth" });
      focusTarget.focus({ preventScroll: true });
      return;
    }
    saveOwnStoreToStorage(result.store);
    showToastMessage("Dados salvos.");
    rerender();
  });
}
