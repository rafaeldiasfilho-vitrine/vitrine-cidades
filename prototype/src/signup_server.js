"use strict";
/* Entrada do lojista e chamadas do cadastro no modo com servidor (cadastro.html?servidor=1).
   Usa a sessão da loja (só nesta aba); nunca a do cliente. Quem autoriza é o banco, a cada chamada. */

function signupRequestCode(email) {
  return requestServer("/auth/v1/otp", { email: email.trim(), create_user: true });
}

function fetchSignupStores(token) {
  return requestServer("/rest/v1/membros?select=loja_id,papel,lojas(slug,nome,farmacia)", null, token);
}

/* Só guarda a sessão depois de achar um vínculo vigente. */
function signupVerifyCode(email, code) {
  var access = openStoreAccess();
  return requestServer("/auth/v1/verify", { email: email.trim(), token: code.trim(), type: "email" }).then(function (session) {
    if (!session || !session.access_token || !session.user || session.user.is_anonymous !== false || !session.user.email_confirmed_at) {
      throw new Error("SESSAO_INVALIDA");
    }
    return fetchSignupStores(session.access_token).then(function (stores) {
      if (!stores.length) { throw new Error("SEM_VINCULO"); }
      saveStoreSession(session, access);
      return stores;
    });
  });
}

/* O "sub" do token separa o rascunho local de cada conta. Não é conferência: isso é do servidor. */
function readSignupAccountId(token) {
  try { return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub || ""; } catch (decodeError) { return ""; }
}

function readSignupToken() { return readServerToken(window.sessionStorage, SERVER_STORE_SESSION_KEY); }

function callSignup(storeId, action, data, revision, niche) {
  return readSignupToken().then(function (token) {
    if (!token) { var failure = new Error("SEM_SESSAO"); failure.status = 401; throw failure; }
    return requestServer("/rest/v1/rpc/cadastro",
      { p_loja: storeId, p_acao: action, p_dados: data, p_revisao: revision, p_nicho: niche }, token);
  });
}
