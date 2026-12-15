"use strict";
/* #/entrar: sign in without a password (demonstration code on screen) for shop owners and the city manager. */

var LOGIN_ERROR_MESSAGES = {
  ERROR_LOGIN_PHONE_INVALID: "Digite o WhatsApp com DDD, por exemplo (14) 99999-0000.",
  ERROR_LOGIN_PHONE_UNKNOWN: "Não achei uma loja aprovada com esse número. Se você ainda não cadastrou, use “Cadastrar minha loja”.",
  ERROR_LOGIN_CODE_WRONG: "Esse código não confere. Confira os 6 números e tente de novo.",
  ERROR_LOGIN_CODE_EXPIRED: "O código venceu (10 minutos). Peça um novo.",
  ERROR_LOGIN_NOT_REQUESTED: "Peça o código primeiro."
};

function buildLoginPhoneStepHtml() {
  return '<form id="login-phone-form" class="login-form" novalidate><div class="field-group"><label class="field-label" for="login-phone">Seu WhatsApp (com DDD)</label>' +
    '<input id="login-phone" class="field-input" type="tel" inputmode="tel" autocomplete="tel" placeholder="(14) 99999-0000"></div>' +
    '<div class="field-error-text" id="login-error" role="alert"></div><button type="submit" class="primary-button">Receber código</button></form>' +
    '<p class="muted-text login-help">Sem senha: você recebe um código de 6 números. Não tem loja ainda? <a class="signup-inline-link" href="#/cadastrar-loja">Cadastrar minha loja</a> · <a class="signup-inline-link" href="#/ajuda">Como funciona</a></p>' +
    '<p class="muted-text login-help">Para ver a demonstração do gestor, use o número <strong>(14) 99999-0000</strong>.</p>';
}

function buildLoginCodeStepHtml(request) {
  var who = request.roleKey === "manager" ? "gestor da cidade" : "dono(a) de " + escapeHtmlText(request.businessName);
  return '<div class="owner-card login-demo-code" role="status"><p>Entrando como <strong>' + who + '</strong>.</p>' +
    '<p class="manager-meta">Demonstração: o app ainda não tem servidor, então o código aparece aqui em vez de chegar por mensagem.</p>' +
    '<p class="login-code-value" aria-label="Código de demonstração">' + request.loginCode + '</p></div>' +
    '<form id="login-code-form" class="login-form" novalidate><div class="field-group"><label class="field-label" for="login-code">Digite o código</label>' +
    '<input id="login-code" class="field-input" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000"></div>' +
    '<div class="field-error-text" id="login-error" role="alert"></div><button type="submit" class="primary-button">Entrar</button>' +
    '<button type="button" class="ghost-button" id="login-back">Usar outro número</button></form>';
}

function showLoginError(resultCode) {
  var errorElement = document.getElementById("login-error");
  if (!errorElement) { return; }
  errorElement.textContent = LOGIN_ERROR_MESSAGES[resultCode] || "Não deu para entrar. Tente de novo.";
  errorElement.classList.add("error-visible");
  errorElement.scrollIntoView({ block: "nearest" });
}

function renderLoginScreen(screenRootElement) {
  var session = loadActiveLoginSession();
  if (session) { window.location.hash = session.roleKey === "manager" ? "#/gestor" : "#/editar-loja"; return; }
  var pendingRequest = loadPendingLoginRequest();
  var body = pendingRequest ? buildLoginCodeStepHtml(pendingRequest) : buildLoginPhoneStepHtml();
  screenRootElement.innerHTML = '<div class="screen-header"><a class="back-button" href="#/" aria-label="Voltar">←</a><h1 class="screen-title">Entrar</h1></div>' +
    '<p class="muted-text" style="margin:0 16px 14px">Para donos de loja e para o gestor da cidade.</p>' + body +
    '<div class="demo-footer-note">Demonstração: a entrada vale só neste aparelho e some em 12 horas ou ao tocar em “Sair”. As telas de loja e de gestor continuam abertas pelo endereço, para você poder mostrar.</div>';
  var phoneForm = document.getElementById("login-phone-form");
  if (phoneForm) {
    phoneForm.addEventListener("submit", function (submitEvent) {
      submitEvent.preventDefault();
      var result = requestDemoLoginCode(document.getElementById("login-phone").value, loadStoreSignups(), Date.now());
      if (result.code !== "SUCCESS_LOGIN_CODE_SENT") { showLoginError(result.code); return; }
      savePendingLoginRequest(result);
      renderLoginScreen(screenRootElement);
    });
  }
  var codeForm = document.getElementById("login-code-form");
  if (codeForm) {
    document.getElementById("login-back").addEventListener("click", function () { savePendingLoginRequest(null); renderLoginScreen(screenRootElement); });
    codeForm.addEventListener("submit", function (submitEvent) {
      submitEvent.preventDefault();
      var result = verifyDemoLoginCode(loadPendingLoginRequest(), document.getElementById("login-code").value, Date.now());
      if (result.code !== "SUCCESS_LOGIN_OK") { showLoginError(result.code); return; }
      saveLoginSession(result.session);
      savePendingLoginRequest(null);
      window.location.hash = result.session.roleKey === "manager" ? "#/gestor" : "#/editar-loja";
    });
  }
}
