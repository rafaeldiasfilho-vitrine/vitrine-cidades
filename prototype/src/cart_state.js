"use strict";
/* Single cart state for the running app. No navegador a sacola mora no IndexedDB (banco próprio "vitrine-sacola",
   que nenhuma versão anterior abre nem limpa), lida e gravada na mesma transação: uma fonte só, com versão e exclusão explícita. O localStorage fica só
   como aviso às outras abas e para versões antigas do app enxergarem uma sacola vazia. Nos testes em Node, sem
   IndexedDB, o localStorage faz o papel do disco. */

var CART_STORAGE_KEY = "vitrine_demo_cart_v1";
var CURRENT_CART_STATE = createEmptyCartState();
var CART_WAS_STORED = false;
var LAST_GENERATED_ORDER = null; /* { messageText, businessName, whatsappNumber } */

var CART_DB = "vitrine-sacola";
var CART_STORE = "sacola";
var CART_RECORD_KEY = "sacola";
var CART_OWED_KEY = "vitrine-demo-cart-owed";
var CART_TURN = null;      /* a vez em andamento: o que está sendo lido e gravado */
var CART_COMMITTED = null; /* último registro lido ou gravado, para desenhar a tela */

function usesCartDatabase() {
  return typeof window !== "undefined" && Boolean(window.indexedDB) && typeof openCartDatabase === "function";
}

var CART_DATABASE = null;
function openCartDatabase() {
  if (CART_DATABASE) { return CART_DATABASE; }
  CART_DATABASE = new Promise(function (resolve, reject) {
    var fail = function () { CART_DATABASE = null; reject(new Error("cart database unavailable")); };
    try {
      var request = window.indexedDB.open(CART_DB, 1);
      request.onupgradeneeded = function () { request.result.createObjectStore(CART_STORE); };
      request.onsuccess = function () {
        request.result.onclose = request.result.onversionchange = function () { request.result.close(); CART_DATABASE = null; };
        resolve(request.result);
      };
      request.onerror = fail;
    } catch (failure) { fail(); }
  });
  return CART_DATABASE;
}

/* Só para começar um roteiro de teste do zero. */
function clearCartDatabase() {
  if (!usesCartDatabase()) { return Promise.resolve(); }
  return openCartDatabase().then(function (database) {
    return new Promise(function (resolve, reject) {
      var transaction = database.transaction(CART_STORE, "readwrite");
      transaction.oncomplete = function () { CART_COMMITTED = null; resolve(); };
      transaction.onabort = function () { reject(transaction.error || new Error("cart not cleared")); };
      transaction.objectStore(CART_STORE).clear();
    });
  });
}

function isCartUnread() { return usesCartDatabase() && !CART_COMMITTED; }

function isCartLost() { return Boolean(CART_COMMITTED && CART_COMMITTED.lost); }
function acknowledgeCartLoss() {
  return withCartLock(function () { if (CART_TURN) { CART_TURN.acknowledged = true; CART_TURN.changed = true; } });
}

function isCartEraseAsked() { return Boolean(CART_COMMITTED && CART_COMMITTED.askErase); }
/* A pergunta que está na tela: qual era e sobre qual versão da sacola. */
function cartEraseTicket() { return isCartEraseAsked() ? { askId: CART_COMMITTED.askId, revision: CART_COMMITTED.revision } : null; }
/* A resposta só vale para a pergunta e a sacola que a pessoa viu, conferidas dentro da vez. Botão velho não muda
   nada: responde false. */
function answerCartErase(ticket, shouldErase) {
  return withCartLock(function () {
    var record = CART_TURN ? CART_TURN.record : null;
    if (!record || !ticket || !record.askErase || record.askId !== ticket.askId || record.revision !== ticket.revision) {
      if (typeof showToastMessage === "function") { showToastMessage(CART_ASK_STALE_TEXT); }
      return false;
    }
    if (shouldErase) { writeCartText(null); CURRENT_CART_STATE = createEmptyCartState(); CART_WAS_STORED = false; return true; }
    CART_TURN.answered = true;
    CART_TURN.changed = true;
    return true;
  });
}

/* undefined = ainda não se sabe (nunca lido): não é sacola vazia. */
function readCartText() {
  if (CART_TURN) { return CART_TURN.text; }
  if (usesCartDatabase()) { return CART_COMMITTED ? CART_COMMITTED.text : undefined; }
  return window.localStorage.getItem(CART_STORAGE_KEY);
}

/* null = apagada de propósito. */
function writeCartText(text) {
  if (CART_TURN) { CART_TURN.text = text; CART_TURN.changed = true; CART_TURN.erased = text === null; return; }
  if (usesCartDatabase()) { throw new Error("cart change outside its turn"); }
  if (text === null) { window.localStorage.removeItem(CART_STORAGE_KEY); return; }
  window.localStorage.setItem(CART_STORAGE_KEY, text);
}

/* Só roda se a vez for gravada de fato. */
function cartAfterCommit(done) { if (CART_TURN) { CART_TURN.after.push(done); } else { done(); } }

function loadCartStateFromStorage() {
  try {
    var storedText = readCartText();
    if (storedText === undefined) { return; }
    /* Sacola apagada em outra aba: a cópia em memória não pode voltar. Sem armazenamento, vale a memória. */
    if (storedText === null) { if (CART_WAS_STORED || usesCartDatabase()) { CURRENT_CART_STATE = createEmptyCartState(); } return; }
    CART_WAS_STORED = true;
    var knownBusinessSlugs = getAllDemoBusinesses().map(function (business) { return business.businessSlug; });
    var validationResult = validateStoredCartState(JSON.parse(storedText), knownBusinessSlugs);
    var isStamped = stampCartLines(validationResult.cartState);
    CURRENT_CART_STATE = validationResult.cartState;
    /* Texto que não é uma sacola não é regravado só por abrir o app: fica até a pessoa mexer na sacola. */
    if (isStamped && (CART_TURN || !usesCartDatabase())) { persistCartStateToStorage(); }
  } catch (storageError) { /* private mode etc.: keep in-memory cart */ }
}

/* Cada linha da sacola tem identidade própria; sacolas guardadas antes disso ganham uma ao abrir. */
function stampCartLines(cartState) {
  var changed = false;
  cartState.items = cartState.items.map(function (cartItem) {
    if (cartItem.lineId) { return cartItem; }
    changed = true;
    return Object.assign({}, cartItem, { lineId: window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID()
      : Date.now().toString(36) + Math.random().toString(36).slice(2) });
  });
  return changed;
}

/* Duas abas não podem ler e regravar a sacola ao mesmo tempo. Toda ação que muda a sacola passa por aqui e roda
   dentro de uma transação de escrita do IndexedDB, que lê a sacola, roda a ação e grava, tudo ou nada.
   Rejeitou = nada foi gravado. */
function withCartLock(work) {
  if (typeof window !== "undefined" && window.indexedDB && typeof openCartDatabase === "function") {
    var hasRun = false;
    var attempt = function () {
      return openCartDatabase().then(function (database) { return runCartTurn(database, function () { hasRun = true; return work(); }); });
    };
    /* A conexão pode ter caído (aba que ficou parada): reabre uma vez, só se nada rodou. */
    return attempt().catch(function (failure) {
      if (hasRun || (failure && failure.cartNotice)) { throw failure; }
      CART_DATABASE = null;
      return attempt();
    }).catch(refuseCartChange);
  }
  try {
    if (typeof navigator !== "undefined" && navigator.userAgent) { return Promise.reject(new Error("cart lock unavailable")).catch(refuseCartChange); }
    return Promise.resolve(work()); /* só os testes no Node, sem navegador */
  } catch (workError) { return Promise.reject(workError); }
}

function refuseCartChange(failure) {
  if (typeof showToastMessage === "function") { showToastMessage((failure && failure.cartNotice) || "Não deu para mexer na sacola agora. Nada foi mudado: tente de novo."); }
  throw failure;
}

var CART_OLD_TAB_TEXT = "Uma aba antiga do Vitrine mexeu na sacola e o que ela pôs não veio para cá. Feche as outras abas, confira a sacola e toque de novo.";
var CART_ERASED_OUTSIDE_TEXT = "O aviso da sacola sumiu ou ficou vazio, talvez por outra versão do Vitrine. Abra a Sacola e diga se ela deve ser apagada.";
var CART_ASK_STALE_TEXT = "A sacola ou a pergunta mudou em outra aba. Nada foi apagado: confira de novo.";
var CART_LOST_TEXT = "A sacola guardada neste aparelho não foi encontrada. Confira antes de pedir.";

/* Cada gravação leva um selo único: dois conteúdos iguais gravados em momentos diferentes não se confundem. */
function serializeCartState(cartState) {
  return JSON.stringify(Object.assign({}, cartState, { seal: Date.now().toString(36) + Math.random().toString(36).slice(2) }));
}

function markCartText(text) {
  if (text === null) { return "vazia"; }
  var hash = 0;
  for (var index = 0; index < text.length; index += 1) { hash = (hash * 31 + text.charCodeAt(index)) | 0; }
  return text.length + ":" + hash;
}

function parseStoredCart(text) { try { return JSON.parse(text) || {}; } catch (parseError) { return {}; } }
function isCartMovedNotice(text) { return text !== null && parseStoredCart(text).movedTo === "banco-local"; }

/* O que fica no localStorage depois da mudança: sacola vazia para versões antigas, e a versão para avisar as abas. */
function writeCartMovedNotice(revision, seen) {
  try {
    var current = window.localStorage.getItem(CART_STORAGE_KEY);
    /* Uma versão antiga gravou depois de esta vez olhar: não apaga, a próxima vez vê e avisa. */
    if (current !== null && current !== seen && !isCartMovedNotice(current) && (parseStoredCart(current).items || []).length) { return; }
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items: [], movedTo: "banco-local", revision: revision })); } catch (storageError) { /* as outras abas releem ao voltar */ }
}

/* Abre a vez a partir do registro guardado. Sem registro, migra o localStorage; leitura que falha interrompe. */
function openCartTurn(record) {
  var turn = { after: [], changed: false, notice: "" };
  if (record && record.format === 2) {
    turn.record = record;
    turn.text = record.text;
    var outside = null;
    try { outside = window.localStorage.getItem(CART_STORAGE_KEY); } catch (storageError) { return turn; }
    turn.seen = outside;
    if (outside !== null && isCartMovedNotice(outside)) { return turn; }
    /* O aviso sumiu ou virou sacola vazia: só uma versão antiga faz isso. Não se adivinha a intenção: pergunta. */
    if (!record.askErase && (outside === null || !(parseStoredCart(outside).items || []).length) && (parseStoredCart(record.text).items || []).length) {
      turn.askErase = true;
      turn.changed = true;
      turn.notice = CART_ERASED_OUTSIDE_TEXT;
    }
    if (outside !== null && markCartText(outside) !== record.migrated && (parseStoredCart(outside).items || []).length) { turn.notice = CART_OLD_TAB_TEXT; }
    turn.after.push(function () { writeCartMovedNotice(record.revision, outside); });
    return turn;
  }
  var legacy = window.localStorage.getItem(CART_STORAGE_KEY);
  turn.seen = legacy;
  turn.record = { format: 2, revision: 0, text: null, migrated: markCartText(legacy) };
  turn.text = legacy;
  turn.changed = true;
  if (isCartMovedNotice(legacy)) { turn.text = null; turn.lost = true; turn.notice = CART_LOST_TEXT; }
  return turn;
}

/* Baixas já decididas que ainda não foram gravadas (a vez abortou): repetir não tira item a mais. */
function readOwedDebits() { try { return JSON.parse(window.localStorage.getItem(CART_OWED_KEY)) || []; } catch (storageError) { return []; } }
function writeOwedDebits(owed) { try { window.localStorage.setItem(CART_OWED_KEY, JSON.stringify(owed)); } catch (storageError) { /* sem o bilhete, vale a vez */ } }
function forgetOwedDebit(sendKey) { writeOwedDebits(readOwedDebits().filter(function (entry) { return entry.key !== sendKey; })); }
function payOwedDebits() {
  readOwedDebits().forEach(function (entry) { debitCartLines(entry.slug, entry.lines, entry.key); });
}

function runCartTurn(database, work) {
  return new Promise(function (resolve, reject) {
    var transaction = database.transaction(CART_STORE, "readwrite");
    var store = transaction.objectStore(CART_STORE);
    var previousState = CURRENT_CART_STATE, previousStored = CART_WAS_STORED;
    var turn = null, answer, failure = null, next = null;
    var request = store.get(CART_RECORD_KEY);
    request.onsuccess = function () {
      try {
        turn = openCartTurn(request.result);
        CART_TURN = turn;
        loadCartStateFromStorage();
        if (turn.notice) {
          failure = new Error("cart needs review");
          failure.cartNotice = turn.notice;
        } else {
          payOwedDebits();
          answer = work();
        }
        next = turn.record;
        if (turn.changed) {
          /* "deleted" só por exclusão pedida; "lost" (sumiu sem pedido) fica até a pessoa dizer que viu. */
          next = { format: 2, revision: turn.record.revision + 1, text: turn.text, migrated: turn.record.migrated,
            deleted: turn.text === null && Boolean(turn.erased || turn.record.deleted), lost: Boolean((turn.record.lost || turn.lost) && !turn.erased && !turn.acknowledged),
            askErase: Boolean((turn.record.askErase || turn.askErase) && !turn.erased && !turn.answered) };
          if (next.askErase) { next.askId = turn.record.askErase ? turn.record.askId : Date.now().toString(36) + Math.random().toString(36).slice(2); }
          store.put(next, CART_RECORD_KEY);
        }
      } catch (turnError) {
        failure = turnError;
        next = null;
        try { transaction.abort(); } catch (abortError) { /* já encerrada */ }
      } finally { CART_TURN = null; }
    };
    transaction.oncomplete = function () {
      CART_COMMITTED = next;
      turn.after.forEach(function (done) { done(); });
      if (turn.changed) { writeCartMovedNotice(next.revision, turn.seen); }
      if (typeof updateCartBadgeCount === "function") { updateCartBadgeCount(); }
      if (failure) { reject(failure); } else { resolve(answer); }
    };
    transaction.onabort = function () {
      CURRENT_CART_STATE = previousState;
      CART_WAS_STORED = previousStored;
      if (typeof updateCartBadgeCount === "function") { updateCartBadgeCount(); }
      reject(failure || transaction.error || new Error("cart turn aborted"));
    };
    transaction.onerror = function () { /* o abort que vem em seguida encerra */ };
  });
}

/* Só lê: atualiza a cópia da tela com o que outra aba gravou. Quem muda a sacola relê dentro da própria vez. */
function refreshCartFromDatabase() {
  if (!usesCartDatabase()) { loadCartStateFromStorage(); return Promise.resolve(); }
  return openCartDatabase().then(function (database) {
    return new Promise(function (resolve, reject) {
      var transaction = database.transaction(CART_STORE, "readonly");
      var request = transaction.objectStore(CART_STORE).get(CART_RECORD_KEY);
      transaction.oncomplete = function () {
        var record = request.result;
        if (!record || record.format !== 2) { reject(new Error("cart not opened")); return; }
        if (!CART_COMMITTED || record.revision >= CART_COMMITTED.revision) { CART_COMMITTED = record; }
        loadCartStateFromStorage();
        if (typeof updateCartBadgeCount === "function") { updateCartBadgeCount(); }
        resolve();
      };
      transaction.onabort = function () { reject(transaction.error || new Error("cart unreadable")); };
    });
  });
}

/* Ao abrir o app: migra se preciso e lê. */
function openStoredCart() {
  if (!usesCartDatabase()) { loadCartStateFromStorage(); return Promise.resolve(); }
  return withCartLock(function () {}).catch(function () { /* já avisado */ });
}

if (typeof window !== "undefined" && window.addEventListener) {
  var refreshQuietly = function () { if (usesCartDatabase() && CART_COMMITTED) { refreshCartFromDatabase().catch(function () { /* a próxima vez avisa */ }); } };
  window.addEventListener("storage", function (storageEvent) { if (storageEvent.key === CART_STORAGE_KEY) { refreshQuietly(); } });
  window.addEventListener("pageshow", refreshQuietly);
  window.addEventListener("focus", refreshQuietly);
}

/* Baixa de um envio aceito. Só responde true com a sacola lida e gravada de fato: leitura que falha ou texto
   estragado não é sacola vazia, e quem chamou mantém a pendência. */
function debitCartLines(businessSlug, sentLines, sendKey) {
  var result;
  try {
    var storedText = readCartText();
    if (storedText === undefined) { return false; }
    var knownBusinessSlugs = getAllDemoBusinesses().map(function (business) { return business.businessSlug; });
    var stored = storedText !== null ? validateStoredCartState(JSON.parse(storedText), knownBusinessSlugs) : { code: "SUCCESS_CART_VALID", cartState: createEmptyCartState() };
    if (stored.code !== "SUCCESS_CART_VALID") { return false; }
    result = consumeSentLines(stored.cartState, businessSlug, sentLines, sendKey);
    if (result.code === "SUCCESS_NOTHING_TO_CONSUME") { cartAfterCommit(function () { if (usesCartDatabase()) { forgetOwedDebit(sendKey); } }); return true; }
    if (result.code !== "SUCCESS_LINES_CONSUMED") { return false; }
    var nextText = serializeCartState(result.cartState);
    writeCartText(nextText);
    if (readCartText() !== nextText) { return false; }
    if (CART_TURN) {
      writeOwedDebits(readOwedDebits().filter(function (entry) { return entry.key !== sendKey; }).concat([{ slug: businessSlug, lines: sentLines, key: sendKey }]));
      cartAfterCommit(function () { forgetOwedDebit(sendKey); });
    }
  } catch (storageError) { return false; }
  /* Já gravado e conferido: não grava de novo, que apagaria o que outra aba pôs depois da conferência. */
  CURRENT_CART_STATE = result.cartState;
  CART_WAS_STORED = true;
  if (typeof updateCartBadgeCount === "function") { updateCartBadgeCount(); }
  return true;
}

/* Responde false quando o armazenamento funciona para ler mas recusou a gravação (cheio, por exemplo). Sem
   armazenamento nenhum, a sacola vive na memória, como sempre. */
function persistCartStateToStorage() {
  try { writeCartText(serializeCartState(CURRENT_CART_STATE)); CART_WAS_STORED = true; return true; } catch (storageError) {
    if (usesCartDatabase()) { return false; }
    try { window.localStorage.getItem(CART_STORAGE_KEY); return false; } catch (readError) { return true; }
  }
}

/* Só muda se gravou: a tela nunca mostra um item que sumiria ao recarregar. */
function replaceCurrentCartState(newCartState) {
  var previousState = CURRENT_CART_STATE;
  CURRENT_CART_STATE = newCartState;
  var isSaved = persistCartStateToStorage();
  if (!isSaved) { CURRENT_CART_STATE = previousState; }
  if (typeof updateCartBadgeCount === "function") { updateCartBadgeCount(); }
  return isSaved;
}

/* Depois de o armazenamento já ter apagado a sacola: esquece a cópia em memória, sem gravar de novo. */
function forgetCurrentCartState() {
  CURRENT_CART_STATE = createEmptyCartState();
  CART_WAS_STORED = false;
  if (typeof updateCartBadgeCount === "function") { updateCartBadgeCount(); }
}

function clearCurrentCartState() {
  replaceCurrentCartState(createEmptyCartState());
}

/* Toda mudança parte da sacola guardada, não da cópia desta aba: outra aba pode ter enviado ou acrescentado. */
function addProductToCurrentCart(businessSlug, product, quantity, selectedAddons, noteText) {
  loadCartStateFromStorage();
  var addResult = addItemToCartState(CURRENT_CART_STATE, businessSlug, product, quantity, selectedAddons, noteText);
  if (addResult.code === "SUCCESS_ITEM_ADDED") {
    stampCartLines(addResult.cartState);
    if (!replaceCurrentCartState(addResult.cartState)) { return { code: "ERROR_CART_NOT_SAVED", cartState: CURRENT_CART_STATE }; }
  }
  return addResult;
}

/* Pela identidade da linha mostrada na tela, nunca pela posição ou pelo conteúdo: se ela já saiu, nada muda. */
function changeCurrentCartItemQuantity(lineId, delta) {
  loadCartStateFromStorage();
  var freshIndex = lineId ? CURRENT_CART_STATE.items.map(function (cartItem) { return cartItem.lineId; }).indexOf(lineId) : -1;
  if (freshIndex === -1) {
    if (typeof updateCartBadgeCount === "function") { updateCartBadgeCount(); } /* redesenha com a sacola atual */
    return { code: "ERROR_ITEM_NOT_FOUND", cartState: CURRENT_CART_STATE };
  }
  var changeResult = changeItemQuantityInCartState(CURRENT_CART_STATE, freshIndex, CURRENT_CART_STATE.items[freshIndex].quantity + delta);
  if (changeResult.code === "SUCCESS_QUANTITY_CHANGED" && !replaceCurrentCartState(changeResult.cartState)) {
    if (typeof showToastMessage === "function") { showToastMessage("Não deu para guardar a mudança neste aparelho. A sacola ficou como estava."); }
    return { code: "ERROR_CART_NOT_SAVED", cartState: CURRENT_CART_STATE };
  }
  return changeResult;
}
