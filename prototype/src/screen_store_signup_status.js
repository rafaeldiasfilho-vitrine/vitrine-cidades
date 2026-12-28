"use strict";
/* #/meu-cadastro: where the merchant sees the request (em análise, aprovado with the first steps, recusado with the reason). */

function buildSignupSummaryHtml(signup) {
  var category = findDemoCategoryBySlug(signup.categorySlug);
  var dayText = signup.openDays.map(function (dayKey) { return STORE_SIGNUP_DAY_LABELS[dayKey]; }).join(", ");
  var hoursText = signup.weeklyHours ? signup.openDays.map(function (key) {
    return STORE_SIGNUP_DAY_LABELS[key] + " " + signup.weeklyHours[key].map(function (pair) { return pair.join(" às "); }).join(" e ");
  }).join(", ") : dayText + ", " + signup.opensAt + " às " + signup.closesAt;
  var handoffText = [signup.deliveryAvailable ? "entrega" : "", signup.pickupAvailable ? "retirada" : ""].filter(Boolean).join(" e ");
  return '<div class="owner-card signup-summary"><h2 class="owner-card-title">' + escapeHtmlText(signup.businessName) + "</h2>" +
    '<p class="manager-meta">' + escapeHtmlText((category ? category.categoryName : "") + " · " + signup.addressLine) + "</p>" +
    '<p class="manager-meta">' + escapeHtmlText(hoursText + " · " + handoffText) + "</p>" +
    '<p class="manager-meta">Enviado por ' + escapeHtmlText(signup.ownerName + " · " + signup.roleText) + " em " + formatManagerDateTime(signup.atMs) + "</p></div>";
}

function buildSignupFirstStepsHtml(signup) {
  var canEditMenu = OWN_STORE_EDITABLE_CATEGORIES.indexOf(signup.categorySlug) !== -1;
  var editorSteps = [
    ["Coloque pelo menos 5 produtos no cardápio, com preço.", "A loja entra na vitrine deste navegador (demonstração) assim que tiver o primeiro produto à vista.", "#/editar-loja", "Montar o cardápio"],
    ["Confira endereço, horário de cada dia, entrega e formas de pagamento.", "Os dados do cadastro já estão lá, é só acertar o que faltar.", "#/editar-loja/dados", "Dados e horário"]
  ];
  var steps = (canEditMenu ? editorSteps : [["O editor da loja para o seu tipo de comércio vem em seguida.", "Por enquanto o gestor da cidade acompanha o seu cadastro.", "#/meu-cadastro", "Voltar ao cadastro"]]).concat([
    ["Imprima o QR da vitrine e deixe no balcão.", "Quem escanear já abre a vitrine da cidade.", "#/divulgar", "Abrir o folheto"]
  ]);
  return '<h2 class="section-heading">Primeiros passos</h2><div class="owner-card"><ol class="signup-steps">' + steps.map(function (step) {
    return "<li><strong>" + escapeHtmlText(step[0]) + '</strong><span class="manager-meta">' + escapeHtmlText(step[1]) + '</span><a class="ghost-button signup-step-link" href="' + step[2] + '">' + escapeHtmlText(step[3]) + "</a></li>";
  }).join("") + "</ol></div>";
}

function buildSignupStatusBodyHtml(signup) {
  if (signup.statusKey === "approved") {
    return '<div class="signup-status signup-status-approved" role="status"><h1 class="screen-title">Cadastro aprovado</h1><p>' + escapeHtmlText(signup.decidedByName) + " aprovou o cadastro de <strong>" +
      escapeHtmlText(signup.businessName) + "</strong>. Os próximos passos estão abaixo.</p></div>" + buildSignupSummaryHtml(signup) + buildSignupFirstStepsHtml(signup) +
      '<div class="demo-footer-note">Demonstração: a loja fica só neste aparelho.</div>';
  }
  if (signup.statusKey === "rejected") {
    var nextStep = describeSignupNextStep(signup.rejectReasonKey).nextStepKey;
    var nextHtml = nextStep === "resend" ? '<div class="field-group"><button type="button" class="primary-button" id="signup-restart">Corrigir e enviar de novo</button></div>'
      : nextStep === "claim_profile" ? '<div class="field-group"><a class="primary-button signup-link-button" href="#/buscar/' + encodeURIComponent(signup.businessName) + '">Procurar a loja na vitrine</a></div>'
      : '<div class="field-group"><a class="ghost-button signup-link-button" href="#/">Voltar ao início</a></div>';
    return '<div class="signup-status signup-status-rejected" role="status"><h1 class="screen-title">Cadastro não aprovado</h1><p>' + escapeHtmlText(describeSignupRejectReason(signup.rejectReasonKey)) + "</p>" +
      '<p class="manager-meta">Conferido por ' + escapeHtmlText(signup.decidedByName) + " em " + formatManagerDateTime(signup.decidedAtMs) + ".</p></div>" +
      buildSignupSummaryHtml(signup) + nextHtml;
  }
  return '<div class="signup-status signup-status-pending" role="status"><h1 class="screen-title">Cadastro em análise</h1><p>O cadastro de <strong>' + escapeHtmlText(signup.businessName) +
    "</strong> ficou guardado neste navegador. Nesta demonstração nada é enviado: o gestor só decide no painel do gestor deste mesmo navegador. Nada aparece na vitrine antes disso.</p></div>" +
    buildSignupSummaryHtml(signup) +
    '<p class="muted-text" style="margin:12px 16px">Quer conferir como ficará? <a class="signup-inline-link" href="#/seu-comercio">Veja a prévia da loja</a>.</p>' +
    '<div class="demo-footer-note">Demonstração: o gestor decide em <a class="signup-inline-link" href="#/gestor">painel do gestor</a>, neste mesmo aparelho.</div>';
}

function renderStoreSignupStatusScreen(screenRootElement) {
  var signup = findLatestSignupOnDevice(loadStoreSignups());
  if (!signup) {
    screenRootElement.innerHTML = '<div class="empty-state"><div class="empty-state-emoji" aria-hidden="true">🏪</div><h1 class="screen-title">Nenhum cadastro neste aparelho</h1>' +
      "<p>Quando você cadastrar a sua loja, o andamento aparece aqui.</p></div>" + '<a class="primary-button empty-state-action" href="#/cadastrar-loja">Cadastrar minha loja</a>';
    return;
  }
  screenRootElement.innerHTML = '<div class="screen-header"><a class="back-button" href="#/seu-comercio" aria-label="Voltar">←</a></div>' + buildSignupStatusBodyHtml(signup);
  var restartButton = document.getElementById("signup-restart");
  if (restartButton) {
    restartButton.addEventListener("click", function () { window.location.hash = "#/cadastrar-loja"; });
  }
}

/* In #/gestor: new-shop requests waiting for a decision, with the reason picker for a refusal. */
function buildSignupQueueHtml(storedSignups) {
  var signups = storedSignups.signups.slice().reverse();
  var headingHtml = '<h2 class="section-heading" id="signup-queue">Cadastros de lojas novas</h2>';
  if (signups.length === 0) { return headingHtml + '<div class="empty-state">Nenhum cadastro. Quando um comerciante enviar “Cadastrar minha loja”, ele aparece aqui.</div><a class="ghost-button" href="#/cadastrar-loja">Cadastrar loja com o comerciante</a>'; }
  var reasonOptions = STORE_SIGNUP_REJECT_REASONS.map(function (reason) { return '<option value="' + reason.reasonKey + '">' + escapeHtmlText(reason.reasonLabel) + "</option>"; }).join("");
  return headingHtml + '<a class="ghost-button" href="#/cadastrar-loja">Cadastrar loja com o comerciante</a><div class="owner-card manager-card">' + signups.map(function (signup) {
    var category = findDemoCategoryBySlug(signup.categorySlug);
    var chipKind = signup.statusKey === "approved" ? "fixed" : signup.statusKey === "rejected" ? "dismissed" : "open";
    var actionsHtml = signup.statusKey === "pending"
      ? '<div class="field-group" style="margin:8px 0"><label class="field-label" for="reason-' + escapeHtmlText(signup.signupId) + '">Motivo, se recusar (o comerciante lê a frase completa)</label><select class="field-select" id="reason-' + escapeHtmlText(signup.signupId) + '">' + reasonOptions + "</select></div>" +
        '<div class="manager-actions"><button type="button" class="ghost-button manager-action" data-signup-id="' + escapeHtmlText(signup.signupId) + '" data-signup-status="approved">Aprovar cadastro</button>' +
        '<button type="button" class="ghost-button manager-action" data-signup-id="' + escapeHtmlText(signup.signupId) + '" data-signup-status="rejected">Recusar</button></div>'
      : '<p class="manager-meta">' + escapeHtmlText(signup.decidedByName) + ", " + formatManagerDateTime(signup.decidedAtMs) + "</p>";
    return '<div class="manager-item"><div class="manager-item-head"><strong>' + escapeHtmlText(signup.businessName) + "</strong>" +
      '<span class="manager-chip manager-chip-' + chipKind + '">' + escapeHtmlText(STORE_SIGNUP_STATUSES[signup.statusKey]) + "</span></div>" +
      '<p class="manager-meta">' + escapeHtmlText((category ? category.categoryName : "") + " · " + signup.addressLine) + "</p>" +
      '<p class="manager-meta">' + escapeHtmlText(signup.ownerName + " · " + signup.roleText + " · WhatsApp " + formatSignupWhatsappNumber(signup.whatsappNumber)) + "</p>" +
      '<p class="manager-meta">Enviado em ' + formatManagerDateTime(signup.atMs) + (signup.assistedByName ? " · cadastro assistido pelo " + escapeHtmlText(signup.assistedByName) : "") + "</p>" + actionsHtml + "</div>";
  }).join("") + "</div>";
}

function wireSignupQueue(screenRootElement, rerenderCallback) {
  screenRootElement.querySelectorAll("[data-signup-id]").forEach(function (decisionButton) {
    decisionButton.addEventListener("click", function () {
      var signupId = decisionButton.getAttribute("data-signup-id");
      var reasonElement = document.getElementById("reason-" + signupId);
      submitStoreSignupDecision(signupId, decisionButton.getAttribute("data-signup-status"), reasonElement ? reasonElement.value : "");
      rerenderCallback();
    });
  });
}
