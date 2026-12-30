"use strict";
/* Pedidos no Supabase (modo de teste, "?servidor=1"). Sem biblioteca: fetch no Auth e na Data API.
   Cliente: sessão anônima guardada neste aparelho. Lojista: e-mail e senha, só nesta aba.
   As telas leem de um cache em memória, atualizado a cada poucos segundos. */

var SERVER_MODE_KEY = "vitrine-server-mode";
var SERVER_CUSTOMER_SESSION_KEY = "vitrine-server-cliente";
var SERVER_STORE_SESSION_KEY = "vitrine-server-lojista";
/* Marca sem dado pessoal, comum às abas deste navegador. Cada entrada da loja fica presa a ela: apagar os dados em
   Privacidade tira a marca, e as sessões das outras abas deixam de valer. Nada muda em outros aparelhos nem no banco. */
var SERVER_STORE_ACCESS_KEY = "vitrine-server-acesso";
var SERVER_REQUEST_TIMEOUT_MS = 20000;
var SERVER_PAGE_SIZE = 200;
var SERVER_HISTORY_SIZE = 40;
var SERVER_POLL_MS = 4000;
/* Colunas pedidas uma a uma: a conta do cliente não é dado da tela, e o banco nem deixa ler. */
var SERVER_ORDER_COLUMNS = "id,codigo,loja_id,cliente_nome,modo,endereco,referencia,meio_pagamento,troco_para_centavos,quando,observacao,total_itens_centavos,taxa_entrega_centavos,total_centavos,estado,motivo_cancelamento,criado_em,atualizado_em";
var SERVER_ORDER_QUERY = "/rest/v1/pedidos?select=" + SERVER_ORDER_COLUMNS + ",lojas(slug,nome),pedido_itens(*),pedido_historico(*)&order=criado_em.desc,id.desc";
var SERVER_OPEN_FILTER = "&estado=not.in.(completed,cancelled)";
var SERVER_CLOSED_FILTER = "&estado=in.(completed,cancelled)";

var SERVER_CUSTOMER_ORDERS = [];
/* A lista vazia só confirma ausência depois de uma consulta bem-sucedida. */
var SERVER_CUSTOMER_LINK = "loading";
function getCustomerOrdersState() { return SERVER_CUSTOMER_LINK; }
var SERVER_STORE_ORDERS = [];
var SERVER_WATCH_TIMER = null;
/* Sobe a cada entrada ou saída da conta da loja: resposta de uma conta anterior é jogada fora. */
var SERVER_STORE_GENERATION = 0;
/* Cada consulta leva um número. Uma resposta só vale se a consulta começou depois do que já está no cache (outra
   resposta ou uma gravação desta aba). A revisão sobe quando o cache muda sem a tela ter sido redesenhada. */
var SERVER_QUERY_NUMBER = 0;
var SERVER_CUSTOMER_APPLIED = 0;
var SERVER_STORE_APPLIED = 0;
var SERVER_DATA_REVISION = 0;
/* Gravação feita por esta aba: consultas começadas antes dela não valem mais. */
function markCustomerCacheWritten() { SERVER_CUSTOMER_APPLIED = SERVER_QUERY_NUMBER; SERVER_DATA_REVISION += 1; }
/* Como anda a caixa da loja: "loading", "ok", "offline" (lista velha) ou "no-access" (conta sem vínculo). */
var SERVER_STORE_LINK = { state: "loading", slugs: [] };
function getStoreInboxState(businessSlug) {
  if (SERVER_STORE_LINK.state === "ok" && SERVER_STORE_LINK.slugs.indexOf(businessSlug) === -1) { return "no-access"; }
  return SERVER_STORE_LINK.state;
}

function readStoreAccess() {
  try { return window.localStorage.getItem(SERVER_STORE_ACCESS_KEY) || ""; } catch (storageError) { return ""; }
}
/* Chamada antes de pedir a entrada: se os dados forem apagados enquanto a resposta não chega, ela não vale. */
function openStoreAccess() {
  var access = readStoreAccess();
  if (access) { return access; }
  access = Date.now().toString(36) + Math.random().toString(36).slice(2);
  try { window.localStorage.setItem(SERVER_STORE_ACCESS_KEY, access); } catch (storageError) { return ""; }
  return access;
}
function saveStoreSession(data, access) {
  if (!access || readStoreAccess() !== access) { throw new Error("ACESSO_ENCERRADO"); }
  var session = toServerSession(data);
  session.access = access;
  writeServerStorage(window.sessionStorage, SERVER_STORE_SESSION_KEY, session);
}

function readServerStorage(storage, key) {
  var value;
  try { value = JSON.parse(storage.getItem(key)); } catch (storageError) { return null; }
  if (value && key === SERVER_STORE_SESSION_KEY && (!value.access || value.access !== readStoreAccess())) {
    writeServerStorage(storage, key, null);
    return null;
  }
  return value;
}
function writeServerStorage(storage, key, value) {
  try { if (value === null) { storage.removeItem(key); } else { storage.setItem(key, JSON.stringify(value)); } } catch (storageError) { /* private mode */ }
}

function isServerMode() {
  if (typeof window === "undefined" || !window.location || typeof VITRINE_SERVER_CONFIG === "undefined") { return false; }
  var stored = null;
  try { stored = window.localStorage.getItem(SERVER_MODE_KEY); } catch (storageError) { /* private mode */ }
  var isOn = resolveServerModeFlag(window.location.search, stored);
  try { window.localStorage.setItem(SERVER_MODE_KEY, isOn ? "1" : "0"); } catch (storageError) { /* private mode */ }
  return isOn;
}

function isServerStore(businessSlug) {
  return isServerMode() && VITRINE_SERVER_CONFIG.storeSlugs.indexOf(businessSlug) !== -1;
}

function requestServer(path, body, accessToken) {
  var headers = { apikey: VITRINE_SERVER_CONFIG.publishableKey, "Content-Type": "application/json" };
  if (accessToken) { headers.Authorization = "Bearer " + accessToken; }
  var controller = typeof AbortController === "function" ? new AbortController() : null;
  var timeoutId = controller ? window.setTimeout(function () { controller.abort(); }, SERVER_REQUEST_TIMEOUT_MS) : null;
  return window.fetch(VITRINE_SERVER_CONFIG.url + path, { method: body ? "POST" : "GET", headers: headers,
    body: body ? JSON.stringify(body) : undefined, cache: "no-store", signal: controller ? controller.signal : undefined }).then(function (response) {
    return response.json().catch(function () { return null; }).then(function (data) {
      if (!response.ok) { var failure = new Error("HTTP " + response.status); failure.status = response.status; failure.data = data; throw failure; }
      return data;
    });
  }).finally(function () { if (timeoutId !== null) { window.clearTimeout(timeoutId); } });
}

function toServerSession(data) {
  return { accessToken: data.access_token, refreshToken: data.refresh_token, expiresAtMs: Date.now() + (data.expires_in - 60) * 1000 };
}

/* Uma renovação ou um cadastro por vez para cada sessão: na aba, pela mesma promessa; entre abas, pela trava do
   navegador quando existe. Sem isso, duas chamadas juntas criavam duas contas anônimas. */
var SERVER_SESSION_QUEUE = {};
function inSessionQueue(key, work) {
  var locked = function () {
    return typeof navigator !== "undefined" && navigator.locks ? navigator.locks.request("vitrine-sessao:" + key, work) : work();
  };
  var next = (SERVER_SESSION_QUEUE[key] || Promise.resolve()).then(locked);
  SERVER_SESSION_QUEUE[key] = next.catch(function () {});
  return next;
}

/* Returns a valid access token for that storage slot, refreshing it when needed; null when there is no session. */
function readServerToken(storage, key) {
  return inSessionQueue(key, function () { return renewServerToken(storage, key); });
}

function renewServerToken(storage, key) {
  var session = readServerStorage(storage, key);
  if (!session) { return Promise.resolve(null); }
  if (Date.now() < session.expiresAtMs) { return Promise.resolve(session.accessToken); }
  var isStillCurrent = function () { var now = readServerStorage(storage, key); return Boolean(now) && now.refreshToken === session.refreshToken; };
  return requestServer("/auth/v1/token?grant_type=refresh_token", { refresh_token: session.refreshToken }).then(function (data) {
    /* Outra aba já trocou (ou encerrou) a sessão: vale a que está guardada. */
    if (!isStillCurrent()) { var other = readServerStorage(storage, key); return other ? other.accessToken : null; }
    var renewed = toServerSession(data);
    if (session.access) { renewed.access = session.access; }
    writeServerStorage(storage, key, renewed);
    return data.access_token;
  }, function (failure) {
    if (failure.status === 400 || failure.status === 401 || failure.status === 403) { if (isStillCurrent()) { writeServerStorage(storage, key, null); } return null; }
    throw failure;
  });
}

function ensureCustomerToken() {
  return inSessionQueue(SERVER_CUSTOMER_SESSION_KEY, function () {
    return renewServerToken(window.localStorage, SERVER_CUSTOMER_SESSION_KEY).then(function (token) {
      if (token) { return token; }
      return requestServer("/auth/v1/signup", {}).then(function (data) {
        /* Sem trava entre abas, quem gravou primeiro vale: a chave do pedido pertence a uma conta só. */
        var first = readServerStorage(window.localStorage, SERVER_CUSTOMER_SESSION_KEY);
        if (first) { return first.accessToken; }
        writeServerStorage(window.localStorage, SERVER_CUSTOMER_SESSION_KEY, toServerSession(data));
        return data.access_token;
      });
    });
  });
}

/* Página seguinte por cursor (data e id do último), para um pedido que mude de estado no meio não empurrar os outros. */
function buildOrderCursor(row) {
  return "&or=" + encodeURIComponent('(criado_em.lt."' + row.criado_em + '",and(criado_em.eq."' + row.criado_em + '",id.lt."' + row.id + '"))');
}

/* Abertos: todos, em páginas. Finalizados: só os mais recentes, lidos depois; quem mudou no meio fica como finalizado. */
function fetchServerOrders(token) {
  var fetchOpen = function (cursor, found) {
    return requestServer(SERVER_ORDER_QUERY + SERVER_OPEN_FILTER + "&limit=" + SERVER_PAGE_SIZE + cursor, null, token).then(function (rows) {
      var all = found.concat(rows);
      return rows.length < SERVER_PAGE_SIZE ? all : fetchOpen(buildOrderCursor(rows[rows.length - 1]), all);
    });
  };
  return fetchOpen("", []).then(function (open) {
    return requestServer(SERVER_ORDER_QUERY + SERVER_CLOSED_FILTER + "&limit=" + SERVER_HISTORY_SIZE, null, token).then(function (closed) {
      var closedIds = closed.map(function (row) { return row.id; });
      return open.filter(function (row) { return closedIds.indexOf(row.id) === -1; }).concat(closed).map(mapServerOrder);
    });
  });
}

function fetchCustomerOrders() {
  return readServerToken(window.localStorage, SERVER_CUSTOMER_SESSION_KEY).then(function (token) {
    if (!token) { return { orders: [], state: "no-session" }; }
    return fetchServerOrders(token).then(function (orders) { return { orders: orders, state: "ok" }; });
  }).catch(function (failure) {
    if (failure.status === 401 || failure.status === 403) { return { orders: [], state: "no-access" }; }
    return { orders: SERVER_CUSTOMER_ORDERS, state: "offline" };
  });
}

/* Uma falha mantém a última lista, marcada como velha; conta sem vínculo não é "nenhum pedido". */
function fetchStoreBox() {
  return readServerToken(window.sessionStorage, SERVER_STORE_SESSION_KEY).then(function (token) {
    if (!token) { return { orders: [], link: { state: "loading", slugs: [] } }; }
    return requestServer("/rest/v1/membros?select=lojas(slug)", null, token).then(function (members) {
      var slugs = members.map(function (member) { return member.lojas && member.lojas.slug; });
      return fetchServerOrders(token).then(function (orders) { return { orders: orders, link: { state: "ok", slugs: slugs } }; });
    });
  }).catch(function (failure) {
    if (failure.status === 403) { return { orders: [], link: { state: "no-access", slugs: [] } }; }
    /* Sem nunca ter lido, não há lista nem para mostrar como velha. */
    var state = SERVER_STORE_LINK.slugs.length ? "offline" : "unreachable";
    return { orders: SERVER_STORE_ORDERS, link: { state: state, slugs: SERVER_STORE_LINK.slugs } };
  });
}

function refreshServerOrders() {
  var generation = SERVER_STORE_GENERATION;
  var number = (SERVER_QUERY_NUMBER += 1);
  return Promise.all([fetchCustomerOrders(), fetchStoreBox()]).then(function (results) {
    var customer = results[0], box = results[1], hasChanged = false;
    if (number > SERVER_CUSTOMER_APPLIED) {
      hasChanged = JSON.stringify([customer.orders, customer.state]) !== JSON.stringify([SERVER_CUSTOMER_ORDERS, SERVER_CUSTOMER_LINK]);
      SERVER_CUSTOMER_APPLIED = number;
      SERVER_CUSTOMER_ORDERS = customer.orders;
      SERVER_CUSTOMER_LINK = customer.state;
    }
    if (generation === SERVER_STORE_GENERATION && number > SERVER_STORE_APPLIED) {
      hasChanged = JSON.stringify([box.orders, box.link]) !== JSON.stringify([SERVER_STORE_ORDERS, SERVER_STORE_LINK]) || hasChanged;
      SERVER_STORE_APPLIED = number;
      SERVER_STORE_ORDERS = box.orders;
      SERVER_STORE_LINK = box.link;
    }
    if (hasChanged) { SERVER_DATA_REVISION += 1; }
    return hasChanged;
  });
}

/* One poll loop for the screen on show; a redraw replaces it, a route change stops it. */
function watchServerOrders(onChange) {
  stopWatchingServerOrders();
  var watch = { timerId: null };
  SERVER_WATCH_TIMER = watch;
  /* O que a tela acabou de desenhar. A consulta de uma vigia anterior pode mudar o cache sem redesenhar. */
  var seenRevision = SERVER_DATA_REVISION;
  var poll = function () {
    refreshServerOrders().then(function () {
      if (SERVER_WATCH_TIMER !== watch) { return; }
      watch.timerId = window.setTimeout(poll, SERVER_POLL_MS);
      if (SERVER_DATA_REVISION !== seenRevision) { seenRevision = SERVER_DATA_REVISION; onChange(); }
    }, function () {
      if (SERVER_WATCH_TIMER === watch) { watch.timerId = window.setTimeout(poll, SERVER_POLL_MS * 2); }
    });
  };
  poll();
  registerRouteCleanup(stopWatchingServerOrders);
}
function stopWatchingServerOrders() {
  if (SERVER_WATCH_TIMER) { window.clearTimeout(SERVER_WATCH_TIMER.timerId); SERVER_WATCH_TIMER = null; }
}

function isStoreSignedIn() {
  return Boolean(readServerStorage(window.sessionStorage, SERVER_STORE_SESSION_KEY));
}
function signInStore(email, password) {
  var access = openStoreAccess();
  return requestServer("/auth/v1/token?grant_type=password", { email: email, password: password }).then(function (data) {
    SERVER_STORE_GENERATION += 1;
    SERVER_STORE_LINK = { state: "loading", slugs: [] };
    SERVER_STORE_ORDERS = [];
    saveStoreSession(data, access);
    return refreshServerOrders();
  });
}
function signOutStore() {
  SERVER_STORE_GENERATION += 1;
  SERVER_STORE_LINK = { state: "loading", slugs: [] };
  writeServerStorage(window.sessionStorage, SERVER_STORE_SESSION_KEY, null);
  SERVER_STORE_ORDERS = [];
}

/* Outra aba apagou os dados: a entrada desta aba acaba na hora, com o que ela tinha em memória. A página que souber se
   redesenhar define onStoreAccessEnded; as demais recarregam. */
function watchStoreAccess() {
  window.addEventListener("storage", function (event) {
    if (event.key !== null && !(event.key === SERVER_STORE_ACCESS_KEY && event.newValue === null)) { return; }
    var hadSession = false;
    try { hadSession = window.sessionStorage.getItem(SERVER_STORE_SESSION_KEY) !== null; } catch (storageError) { /* sem leitura */ }
    if (!hadSession || readStoreAccess()) { return; }
    signOutStore();
    if (typeof window.onStoreAccessEnded === "function") { window.onStoreAccessEnded(); } else { window.location.reload(); }
  });
}
if (typeof window !== "undefined" && window.addEventListener) { watchStoreAccess(); }

function changeServerOrderStatus(serverId, actionName, cancelReasonText) {
  var generation = SERVER_STORE_GENERATION, access = readStoreAccess();
  /* Mesma conta do toque: ninguém entrou, saiu ou apagou os dados no meio. Senão, o retorno não vale para a tela. */
  var isSameAccount = function () { return generation === SERVER_STORE_GENERATION && access === readStoreAccess(); };
  var changed = { code: "ERROR_SESSION_CHANGED" };
  return readServerToken(window.sessionStorage, SERVER_STORE_SESSION_KEY).then(function (token) {
    /* O token pode ter esperado na fila ou na renovação: só sai se ainda é o da entrada guardada. */
    if (!isSameAccount()) { return changed; }
    var session = readServerStorage(window.sessionStorage, SERVER_STORE_SESSION_KEY);
    if (!token || !session || session.accessToken !== token) { var ended = new Error("SEM_SESSAO"); ended.status = 401; throw ended; }
    return requestServer("/rest/v1/rpc/mudar_estado_pedido", { p_pedido: serverId, p_acao: actionName, p_motivo: cancelReasonText || "" }, token).then(function (result) {
      /* A ação já enviada pode ter valido no servidor; aqui só não se mostra para quem não a pediu. */
      if (!isSameAccount()) { return changed; }
      if (result && result.pedido) {
        /* Quem chamou redesenha o painel; consulta começada antes desta resposta não desfaz a ação. */
        SERVER_STORE_APPLIED = SERVER_QUERY_NUMBER;
        var updated = mapServerOrder(result.pedido);
        SERVER_STORE_ORDERS = SERVER_STORE_ORDERS.map(function (order) { return order.serverId === updated.serverId ? updated : order; });
      }
      return result && result.pedido && !result.erro ? { code: "SUCCESS_ACTION_APPLIED", appOrder: mapServerOrder(result.pedido) } : { code: "ERROR_ACTION_NOT_ALLOWED" };
    });
  }).catch(function (failure) {
    if (!isSameAccount()) { return changed; }
    throw failure;
  });
}

/* Fixed notice on every screen: this mode writes to a real database. */
function showServerModeBanner() {
  if (!isServerMode() || typeof document === "undefined" || document.getElementById("server-mode-banner")) { return; }
  var banner = document.createElement("p");
  banner.id = "server-mode-banner";
  banner.className = "server-mode-banner";
  banner.setAttribute("role", "note");
  banner.textContent = "Teste com servidor: use só nome e endereço inventados. O pedido fica gravado no banco.";
  document.body.insertBefore(banner, document.body.firstChild);
}
if (typeof document !== "undefined") { showServerModeBanner(); }
