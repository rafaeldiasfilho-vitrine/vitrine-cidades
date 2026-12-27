"use strict";
/* "Privacidade e meus dados" (pacote 3a, 14/12): what this app keeps on the device, in plain words, and how to erase it.
   The prototype has no server, so everything listed here lives only in this browser. Pure: storages are passed in. */

var DEVICE_DATA_LOCAL_PREFIXES = ["vitrine-demo-", "vitrine_demo_"];
var DEVICE_DATA_GROUPS = [
  { groupKey: "bag", label: "Sua sacola", detail: "Os itens que você pôs na sacola.", keys: ["vitrine_demo_cart_v1", "vitrine-demo-cart-owed"] },
  { groupKey: "orders", label: "Pedidos pelo app e de mesa", detail: "Itens, nome e endereço de entrega dos pedidos, e pedidos e chamados de mesa. Somem depois de 2 dias.", keys: ["vitrine-demo-app-orders-v2", "vitrine-demo-app-orders-v1", "vitrine-demo-table-orders-v1"] },
  { groupKey: "checkout", label: "Nome e endereço lembrados", detail: "Só existe se você marcou “lembrar meus dados”. Some sozinho em 90 dias.", keys: ["vitrine-demo-saved-checkout-v1"] },
  { groupKey: "stores", label: "Lojas salvas", detail: "A lista de “Minhas lojas”.", keys: ["vitrine-demo-saved-stores-v1"] },
  { groupKey: "reports", label: "Avisos e sugestões que você enviou", detail: "Informar erro, sugerir loja e “tenho interesse”, sem nome nem telefone. Some em 30 dias.", keys: ["vitrine-demo-community-reports-v1"] },
  { groupKey: "merchant", label: "Cadastro e dados de comerciante ou gestor", detail: "Cadastro de loja, pedidos de assumir perfil e decisões do gestor somem em 90 dias. Cardápio, marcações do dia, metas, números do painel, escala de plantão e acesso ficam até você apagar.",
    sessionKeys: ["vitrine_demo_login_pending_v1"],
    keys: ["vitrine-demo-duty-roster-v1", "vitrine-demo-login-v1", "vitrine-demo-store-signups-v1", "vitrine-demo-own-store-v1", "vitrine-demo-profile-claims-v1", "vitrine-demo-city-manager-v1", "vitrine-demo-daily-v1", "vitrine-demo-activity-v1", "vitrine-demo-month-goal-v1", "vitrine-demo-week-goal-v1", "vitrine-profile-demo-1"] }
];
var DEVICE_DATA_SESSION_KEYS = ["vitrine_demo_whatsapp_number_v1"];
/* Só aparece para quem usou o teste com servidor. */
var SERVER_TEST_GROUP = { groupKey: "serverTest", label: "Teste com servidor", detail: "A chave que evita pedido repetido, as contas de teste e o rascunho do cadastro da loja neste aparelho. Apagar também encerra a entrada da loja nas outras abas deste navegador; para ver de novo é preciso entrar outra vez. O que já foi gravado no banco não é apagado, e outros aparelhos não mudam.",
  keys: ["vitrine-server-acesso", "vitrine-server-envio-pendente", "vitrine-server-cliente", "vitrine-server-aparelho", "vitrine-server-geracao"], sessionKeys: ["vitrine-server-lojista"],
  /* Um rascunho por conta e loja (cadastro.html): só o começo do nome é conhecido. */
  keyPrefixes: ["vitrine-cadastro-servidor:"],
  /* Controle de envio, sem dado pessoal, criado também na demonstração: é apagado junto, mas não faz o grupo aparecer. */
  eraseOnlyKeys: ["vitrine-envio-portao", "vitrine-envio-saiu"] };

function readStorageValue(storage, key) {
  try { return storage ? storage.getItem(key) : null; } catch (storageError) { return null; }
}

function listStorageKeys(storage) {
  var keys = [];
  try { for (var index = 0; storage && index < storage.length; index += 1) { keys.push(storage.key(index)); } } catch (storageError) { return keys; }
  return keys;
}

function keysWithPrefixes(storage, prefixes) {
  return listStorageKeys(storage).filter(function (key) {
    return typeof key === "string" && (prefixes || []).some(function (prefix) { return key.indexOf(prefix) === 0; });
  });
}

function isDeviceDataKey(key) {
  return typeof key === "string" && DEVICE_DATA_LOCAL_PREFIXES.some(function (prefix) { return key.indexOf(prefix) === 0; });
}

/* The app writes empty shells ([], {"orders":[],"calls":[]}) after pruning; those are not "data about you". */
function isEmptyStoredValue(value) {
  if (value === null || value === "" || value === "[]") { return true; }
  try {
    var parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Object.keys(parsed).length === 0) { return false; }
    return Object.keys(parsed).every(function (field) {
      var content = parsed[field];
      return Boolean(content) && typeof content === "object" && Object.keys(content).length === 0;
    });
  } catch (parseError) { return false; }
}

/* One line per group, with whether something is stored now. */
function summarizeDeviceData(localStorageLike, sessionStorageLike) {
  var groups = DEVICE_DATA_GROUPS.map(function (group) {
    var hasData = group.keys.some(function (key) { return !isEmptyStoredValue(readStorageValue(localStorageLike, key)); }) ||
      (group.sessionKeys || []).some(function (key) { return readStorageValue(sessionStorageLike, key) !== null; });
    return { groupKey: group.groupKey, label: group.label, detail: group.detail, hasData: hasData };
  });
  var hasTestNumber = DEVICE_DATA_SESSION_KEYS.some(function (key) { return readStorageValue(sessionStorageLike, key) !== null; });
  groups.push({ groupKey: "testNumber", label: "WhatsApp de teste desta demonstração", detail: "O número que você digitou para receber a mensagem pronta. Fica só nesta aba e some ao fechá-la.", hasData: hasTestNumber });
  var hasServerData = SERVER_TEST_GROUP.keys.concat(keysWithPrefixes(localStorageLike, SERVER_TEST_GROUP.keyPrefixes)).some(function (key) { return !isEmptyStoredValue(readStorageValue(localStorageLike, key)); }) ||
    SERVER_TEST_GROUP.sessionKeys.some(function (key) { return readStorageValue(sessionStorageLike, key) !== null; });
  if (hasServerData) { groups.push({ groupKey: SERVER_TEST_GROUP.groupKey, label: SERVER_TEST_GROUP.label, detail: SERVER_TEST_GROUP.detail, hasData: true }); }
  return { groups: groups, hasAnyData: groups.some(function (group) { return group.hasData; }) };
}

/* groupKey "all" erases every key of the app, including ones no group knows (a later version's). Other sites' data is never touched. */
function eraseDeviceData(localStorageLike, sessionStorageLike, groupKey) {
  var localKeys;
  var sessionKeys = [];
  if (groupKey === "all") {
    localKeys = listStorageKeys(localStorageLike).filter(isDeviceDataKey);
    DEVICE_DATA_GROUPS.forEach(function (group) { sessionKeys = sessionKeys.concat(group.sessionKeys || []); });
    sessionKeys = sessionKeys.concat(DEVICE_DATA_SESSION_KEYS, SERVER_TEST_GROUP.sessionKeys);
    /* A marca de acesso da loja sai primeiro: as outras abas param antes de o resto ser apagado. */
    localKeys = SERVER_TEST_GROUP.keys.concat(localKeys, SERVER_TEST_GROUP.eraseOnlyKeys, keysWithPrefixes(localStorageLike, SERVER_TEST_GROUP.keyPrefixes),
      DEVICE_DATA_GROUPS.reduce(function (found, group) { return found.concat(group.keys.filter(function (key) { return !isDeviceDataKey(key); })); }, []));
  } else if (groupKey === "testNumber") {
    localKeys = [];
    sessionKeys = DEVICE_DATA_SESSION_KEYS;
  } else {
    var group = DEVICE_DATA_GROUPS.concat(SERVER_TEST_GROUP).find(function (candidate) { return candidate.groupKey === groupKey; });
    if (!group) { return { code: "ERROR_DATA_GROUP_UNKNOWN", removedCount: 0 }; }
    localKeys = group.keys.concat(group.eraseOnlyKeys || [], keysWithPrefixes(localStorageLike, group.keyPrefixes));
    sessionKeys = group.sessionKeys || [];
  }
  /* Só conta como apagado o que sumiu de fato: o armazenamento pode recusar sem avisar. */
  var removedCount = 0;
  var failedCount = 0;
  /* Leitura que falha não é ausência: undefined = "não deu para saber". */
  var readOrUnknown = function (storageLike, key) {
    try { return storageLike.getItem(key); } catch (storageError) { return undefined; }
  };
  var removeFrom = function (storageLike, key) {
    if (!storageLike || readOrUnknown(storageLike, key) === null) { return; }
    try { storageLike.removeItem(key); } catch (storageError) { /* conferido abaixo */ }
    if (readOrUnknown(storageLike, key) === null) { removedCount += 1; } else { failedCount += 1; }
  };
  /* "Apagar tudo" também apaga chaves que só a lista conhece: sem conseguir listar, não dá para confirmar. */
  if (groupKey === "all" || groupKey === SERVER_TEST_GROUP.groupKey) {
    try { for (var index = 0; localStorageLike && index < localStorageLike.length; index += 1) { localStorageLike.key(index); } } catch (storageError) { failedCount += 1; }
  }
  localKeys.forEach(function (key) { removeFrom(localStorageLike, key); });
  sessionKeys.forEach(function (key) { removeFrom(sessionStorageLike, key); });
  return { code: failedCount ? "ERROR_DATA_NOT_ERASED" : "SUCCESS_DATA_ERASED", removedCount: removedCount, failedCount: failedCount };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { DEVICE_DATA_GROUPS: DEVICE_DATA_GROUPS, DEVICE_DATA_SESSION_KEYS: DEVICE_DATA_SESSION_KEYS, isDeviceDataKey: isDeviceDataKey,
    summarizeDeviceData: summarizeDeviceData, eraseDeviceData: eraseDeviceData };
}
