"use strict";
/* Pedidos no Supabase (modo de teste, "?servidor=1"). Sem biblioteca: fetch no Auth e na Data API.
   Cliente: sessão anônima guardada neste aparelho. Lojista: e-mail e senha, só nesta aba.
   As telas leem de um cache em memória, atualizado a cada poucos segundos. */

var SERVER_MODE_KEY = "vitrine-server-mode";
var SERVER_CUSTOMER_SESSION_KEY = "vitrine-server-cliente";
var SERVER_STORE_SESSION_KEY = "vitrine-server-lojista";
var SERVER_PENDING_KEY = "vitrine-server-envio-pendente";
var SERVER_POLL_MS = 4000;
var SERVER_ORDER_QUERY = "/rest/v1/pedidos?select=*,lojas(slug,nome),pedido_itens(*),pedido_historico(*)&order=criado_em.desc&limit=40";

var SERVER_CUSTOMER_ORDERS = [];
var SERVER_STORE_ORDERS = [];
var SERVER_WATCH_TIMER = null;

function readServerStorage(storage, key) {
  try { return JSON.parse(storage.getItem(key)); } catch (storageError) { return null; }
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
  return window.fetch(VITRINE_SERVER_CONFIG.url + path, { method: body ? "POST" : "GET", headers: headers,
    body: body ? JSON.stringify(body) : undefined, cache: "no-store" }).then(function (response) {
    return response.json().catch(function () { return null; }).then(function (data) {
      if (!response.ok) { var failure = new Error("HTTP " + response.status); failure.status = response.status; throw failure; }
      return data;
    });
  });
}

function toServerSession(data) {
  return { accessToken: data.access_token, refreshToken: data.refresh_token, expiresAtMs: Date.now() + (data.expires_in - 60) * 1000 };
}

/* Returns a valid access token for that storage slot, refreshing it when needed; null when there is no session. */
function readServerToken(storage, key) {
  var session = readServerStorage(storage, key);
  if (!session) { return Promise.resolve(null); }
  if (Date.now() < session.expiresAtMs) { return Promise.resolve(session.accessToken); }
  return requestServer("/auth/v1/token?grant_type=refresh_token", { refresh_token: session.refreshToken }).then(function (data) {
    writeServerStorage(storage, key, toServerSession(data));
    return data.access_token;
  }, function (failure) {
    if (failure.status === 400 || failure.status === 401 || failure.status === 403) { writeServerStorage(storage, key, null); return null; }
    throw failure;
  });
}

function ensureCustomerToken() {
  return readServerToken(window.localStorage, SERVER_CUSTOMER_SESSION_KEY).then(function (token) {
    if (token) { return token; }
    return requestServer("/auth/v1/signup", {}).then(function (data) {
      writeServerStorage(window.localStorage, SERVER_CUSTOMER_SESSION_KEY, toServerSession(data));
      return data.access_token;
    });
  });
}

/* The key is saved before the first try and reused while the same order has no answer: a lost reply never doubles it. */
function sendOrderToServer(body) {
  var signature = JSON.stringify(body);
  var pending = readServerStorage(window.localStorage, SERVER_PENDING_KEY) || {};
  var entry = pending[body.loja] && pending[body.loja].signature === signature ? pending[body.loja] : { signature: signature, key: window.crypto.randomUUID() };
  pending[body.loja] = entry;
  writeServerStorage(window.localStorage, SERVER_PENDING_KEY, pending);
  return ensureCustomerToken().then(function (token) {
    return requestServer("/rest/v1/rpc/enviar_pedido", { p: Object.assign({ chave: entry.key }, body) }, token);
  }).then(function (result) {
    var stillPending = readServerStorage(window.localStorage, SERVER_PENDING_KEY) || {};
    delete stillPending[body.loja];
    writeServerStorage(window.localStorage, SERVER_PENDING_KEY, stillPending);
    if (result && result.pedido) {
      var appOrder = mapServerOrder(result.pedido);
      SERVER_CUSTOMER_ORDERS = [appOrder].concat(SERVER_CUSTOMER_ORDERS.filter(function (order) { return order.serverId !== appOrder.serverId; }));
      return { code: "SUCCESS_SENT_BY_APP", appOrder: appOrder };
    }
    return { code: "ERROR_SERVER_REFUSED", response: result };
  });
}

function fetchServerOrders(storage, key) {
  return readServerToken(storage, key).then(function (token) {
    if (!token) { return []; }
    return requestServer(SERVER_ORDER_QUERY, null, token).then(function (rows) { return rows.map(mapServerOrder); });
  });
}

function refreshServerOrders() {
  return Promise.all([fetchServerOrders(window.localStorage, SERVER_CUSTOMER_SESSION_KEY), fetchServerOrders(window.sessionStorage, SERVER_STORE_SESSION_KEY)])
    .then(function (lists) {
      var hasChanged = JSON.stringify(lists) !== JSON.stringify([SERVER_CUSTOMER_ORDERS, SERVER_STORE_ORDERS]);
      SERVER_CUSTOMER_ORDERS = lists[0];
      SERVER_STORE_ORDERS = lists[1];
      return hasChanged;
    });
}

/* One poll loop for the screen on show; a redraw replaces it, a route change stops it. */
function watchServerOrders(onChange) {
  stopWatchingServerOrders();
  var watch = { timerId: null };
  SERVER_WATCH_TIMER = watch;
  var poll = function () {
    refreshServerOrders().then(function (hasChanged) {
      if (SERVER_WATCH_TIMER !== watch) { return; }
      watch.timerId = window.setTimeout(poll, SERVER_POLL_MS);
      if (hasChanged) { onChange(); }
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
  return requestServer("/auth/v1/token?grant_type=password", { email: email, password: password }).then(function (data) {
    writeServerStorage(window.sessionStorage, SERVER_STORE_SESSION_KEY, toServerSession(data));
    return refreshServerOrders();
  });
}
function signOutStore() {
  writeServerStorage(window.sessionStorage, SERVER_STORE_SESSION_KEY, null);
  SERVER_STORE_ORDERS = [];
}

function changeServerOrderStatus(serverId, actionName, cancelReasonText) {
  return readServerToken(window.sessionStorage, SERVER_STORE_SESSION_KEY).then(function (token) {
    return requestServer("/rest/v1/rpc/mudar_estado_pedido", { p_pedido: serverId, p_acao: actionName, p_motivo: cancelReasonText || "" }, token);
  }).then(function (result) {
    if (result && result.pedido) {
      var updated = mapServerOrder(result.pedido);
      SERVER_STORE_ORDERS = SERVER_STORE_ORDERS.map(function (order) { return order.serverId === updated.serverId ? updated : order; });
    }
    return result && result.pedido && !result.erro ? { code: "SUCCESS_ACTION_APPLIED", appOrder: mapServerOrder(result.pedido) } : { code: "ERROR_ACTION_NOT_ALLOWED" };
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
