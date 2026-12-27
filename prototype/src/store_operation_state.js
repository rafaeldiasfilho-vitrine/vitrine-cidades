"use strict";
/* Modo com servidor: lê estado_da_loja das lojas do servidor e grava as marcas do lojista.
   As telas continuam lendo os dados em memória; aqui eles passam a refletir só o que o banco respondeu.
   Sem leitura válida a loja fica "não conferida": nunca aberta, nunca com pedido liberado. */

var STORE_OPERATION_POLL_MS = 10000;
var STORE_OPERATION_MAX_AGE_MS = 30000; /* três leituras perdidas e o estado deixa de valer */
var STORE_OPERATION_STATE = {}; /* slug -> { status, state } */
var STORE_OPERATION_WRITES = {}; /* chave do controle -> visão de reduceStoreWrite */
var STORE_OPERATION_NOTICES = {}; /* chave do controle -> { text, typed }: fica até "Entendi" ou um novo envio */
var STORE_OPERATION_EXPIRY_TIMER = null;
var STORE_OPERATION_SEQ = 0;
var STORE_OPERATION_ATTEMPT = 0;
var STORE_OPERATION_APPLIED = {};
var STORE_OPERATION_LISTENERS = [];

function listOperationSlugs() {
  return typeof isServerMode === "function" && isServerMode() ? VITRINE_SERVER_CONFIG.storeSlugs.slice() : [];
}

function readMonotonicMs() {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/* Leitura boa e ainda dentro da validade dada pelo servidor. */
function isStoreOperationFresh(slug) {
  var entry = STORE_OPERATION_STATE[slug];
  return Boolean(entry && entry.status === "conferido" && !isStoreOperationExpired(entry.stamp, readMonotonicMs(), Date.now()));
}

/* Devolve as lojas cuja leitura venceu agora; elas passam a "não conferida". */
function expireStoreOperations() {
  var expired = Object.keys(STORE_OPERATION_STATE).filter(function (slug) {
    return STORE_OPERATION_STATE[slug].status === "conferido" && !isStoreOperationFresh(slug);
  });
  expired.forEach(function (slug) {
    STORE_OPERATION_STATE[slug] = { status: "nao_conferido", state: STORE_OPERATION_STATE[slug].state };
    writeOperationIntoDemoData(slug);
  });
  if (expired.length) { STORE_OPERATION_LISTENERS.forEach(function (listener) { listener(expired); }); }
  return expired;
}

function scheduleStoreOperationExpiry() {
  var waits = Object.keys(STORE_OPERATION_STATE).map(function (slug) { return STORE_OPERATION_STATE[slug]; })
    .filter(function (entry) { return entry.status === "conferido" && entry.stamp; })
    .map(function (entry) { return entry.stamp.lifeMs - (readMonotonicMs() - entry.stamp.mono); });
  if (typeof window === "undefined" || !window.setTimeout) { return; }
  window.clearTimeout(STORE_OPERATION_EXPIRY_TIMER);
  if (waits.length) {
    STORE_OPERATION_EXPIRY_TIMER = window.setTimeout(function () {
      /* Venceu (o dia ou o horário pode ter virado): confere de novo sem esperar a próxima volta. */
      expireStoreOperations().forEach(function (slug) {
        refreshStoreOperation(slug).then(function () { STORE_OPERATION_LISTENERS.forEach(function (listener) { listener([slug]); }); });
      });
      scheduleStoreOperationExpiry();
    }, Math.max(250, Math.min.apply(null, waits)));
  }
}

function writeOperationIntoDemoData(slug) {
  var business = findDemoBusinessBySlug(slug);
  var entry = STORE_OPERATION_STATE[slug];
  if (!business) { return; }
  if (!entry || entry.status !== "conferido") {
    replaceDemoBusinessEverywhere(Object.assign({}, business, { operationUnchecked: true, serverOperation: null }));
    return;
  }
  var next = applyServerStateToBusiness(business, entry.state);
  next.operationUnchecked = false;
  next.serverOperation = { aberta: entry.state.aberta === true, vale: function () { return isStoreOperationFresh(slug); } };
  if (Array.isArray(next.menuSections)) {
    var soldOut = {};
    entry.state.itens.forEach(function (item) { soldOut[item.item] = item.acabou === true; });
    next.menuSections = next.menuSections.map(function (section) {
      return Object.assign({}, section, { products: section.products.map(function (product) {
        return Object.assign({}, product, { soldOut: soldOut[product.productSlug] !== false });
      }) });
    });
  }
  replaceDemoBusinessEverywhere(next);
}

function readOperationFingerprint(slug) {
  var entry = STORE_OPERATION_STATE[slug];
  return JSON.stringify(entry ? [entry.status, entry.state || null] : null);
}

function refreshStoreOperation(slug) {
  STORE_OPERATION_SEQ += 1;
  var sequence = STORE_OPERATION_SEQ;
  var asked = { mono: readMonotonicMs(), wall: Date.now() }; /* a validade conta do pedido, não da chegada */
  return requestServer("/rest/v1/rpc/estado_da_loja", { p_slug: slug })
    .then(function (body) { return readStoreOperationState({ ok: true, body: body }, slug); }, function () { return { status: "nao_conferido" }; })
    .then(function (entry) {
      if (sequence < (STORE_OPERATION_APPLIED[slug] || 0)) { return false; } /* resposta mais velha que a já usada */
      STORE_OPERATION_APPLIED[slug] = sequence;
      var before = readOperationFingerprint(slug);
      var known = STORE_OPERATION_STATE[slug];
      if (entry.status === "conferido") {
        var body = Object.assign({}, entry.state);
        var stamp = { mono: asked.mono, wall: asked.wall, lifeMs: measureStoreOperationLife(body, STORE_OPERATION_MAX_AGE_MS) };
        delete body.segundos_ate_virar; /* muda a cada leitura e não é desenhado */
        entry = { status: "conferido", state: body, stamp: stamp };
        /* Resposta que demorou demais, ou de um dia anterior ao já visto, não é conferência. */
        if (isStoreOperationExpired(stamp, readMonotonicMs(), Date.now()) || (known && known.state && body.hoje < known.state.hoje)) { entry = { status: "nao_conferido" }; }
      }
      /* A última leitura boa fica guardada só para o painel mostrar como possivelmente antiga. */
      if (entry.status !== "conferido" && known) { entry = { status: entry.status, state: known.state }; }
      STORE_OPERATION_STATE[slug] = entry;
      var released = false;
      Object.keys(STORE_OPERATION_WRITES).forEach(function (key) {
        var view = STORE_OPERATION_WRITES[key];
        if (view.slug !== slug || view.phase === "saving" || entry.status !== "conferido" || sequence < (view.after || 0)) { return; }
        if (view.phase !== "ready" || view.awaitingRead) { released = true; }
        delete STORE_OPERATION_WRITES[key];
      });
      writeOperationIntoDemoData(slug);
      scheduleStoreOperationExpiry();
      return released || readOperationFingerprint(slug) !== before;
    });
}

function refreshAllStoreOperations() {
  return Promise.all(listOperationSlugs().map(function (slug) {
    return refreshStoreOperation(slug).then(function (changed) { return changed ? slug : ""; });
  })).then(function (slugs) {
    var changed = slugs.filter(Boolean);
    if (changed.length) { STORE_OPERATION_LISTENERS.forEach(function (listener) { listener(changed); }); }
    return changed;
  });
}

/* Nada é enviado: o controle espera uma leitura válida e um novo toque. */
function refuseStaleStoreWrite(slug, controlKey, request) {
  delete STORE_OPERATION_WRITES[controlKey];
  STORE_OPERATION_NOTICES[controlKey] = { note: "vencido", typed: request.typed || null };
  if (!expireStoreOperations().length) { STORE_OPERATION_LISTENERS.forEach(function (listener) { listener([slug]); }); }
  refreshStoreOperation(slug).then(function () { STORE_OPERATION_LISTENERS.forEach(function (listener) { listener([slug]); }); });
  return { phase: "stale", note: "vencido" };
}

/* request: { rpc, args }. Uma tentativa por toque; sem resposta nada é reenviado. */
function sendStoreOperationWrite(slug, controlKey, request) {
  var pending = STORE_OPERATION_WRITES[controlKey];
  if (pending && (pending.phase !== "ready" || pending.awaitingRead)) { return Promise.resolve(pending); } /* duplo toque ou Enter */
  /* A tela pode estar velha (aba que voltou, relógio do aviso atrasado): confere no ato, não no último desenho. */
  if (!isStoreOperationFresh(slug)) { return Promise.resolve(refuseStaleStoreWrite(slug, controlKey, request)); }
  STORE_OPERATION_ATTEMPT += 1;
  var attempt = STORE_OPERATION_ATTEMPT;
  var view = reduceStoreWrite({ phase: "ready", current: null, note: "" }, { type: "tap", request: request, attempt: attempt });
  view.slug = slug;
  STORE_OPERATION_WRITES[controlKey] = view;
  delete STORE_OPERATION_NOTICES[controlKey];
  var finish = function (event) {
    /* Conta que saiu ou toque mais novo no mesmo controle: esta resposta não vale mais. */
    if (STORE_OPERATION_WRITES[controlKey] !== view) { return Promise.resolve(view); }
    event.attempt = attempt;
    var next = reduceStoreWrite(view, event);
    next.slug = slug;
    if (next.note === "mudou_em_outro_lugar" || next.note === "dia_mudou" || next.note === "recusado" || next.note === "unknown") {
      /* Fica travado até uma leitura válida, e o aviso continua depois dela. */
      next.awaitingRead = true;
      STORE_OPERATION_NOTICES[controlKey] = { note: next.note, typed: request.typed || null };
    }
    next.after = STORE_OPERATION_SEQ + 1; /* só uma leitura começada depois disto libera o controle */
    STORE_OPERATION_WRITES[controlKey] = next;
    STORE_OPERATION_LISTENERS.forEach(function (listener) { listener([slug]); });
    return refreshStoreOperation(slug).then(function () { STORE_OPERATION_LISTENERS.forEach(function (listener) { listener([slug]); }); return next; });
  };
  STORE_OPERATION_LISTENERS.forEach(function (listener) { listener([slug]); });
  return readServerToken(window.sessionStorage, SERVER_STORE_SESSION_KEY).then(function (token) {
    if (!token) { return finish({ type: "answer", body: { erro: "SEM_SESSAO" } }); }
    if (STORE_OPERATION_WRITES[controlKey] !== view) { return view; }
    if (!isStoreOperationFresh(slug)) { return refuseStaleStoreWrite(slug, controlKey, request); } /* o token demorou */
    return requestServer("/rest/v1/rpc/" + request.rpc, request.args, token).then(function (body) { return finish({ type: "answer", body: body }); });
  }).catch(function (failure) {
    if (failure && (failure.status === 401 || failure.status === 403)) { return finish({ type: "answer", body: { erro: "SEM_SESSAO" } }); }
    return finish({ type: "no_answer" });
  });
}

/* Primeiro tudo "não conferido", depois a leitura: nada aparece aberto antes de o servidor responder. */
function startStoreOperation() {
  var slugs = listOperationSlugs();
  if (!slugs.length) { return; }
  slugs.forEach(writeOperationIntoDemoData);
  var timerId = null;
  var poll = function () {
    window.clearTimeout(timerId);
    expireStoreOperations(); /* ao voltar para a tela, o que venceu cai antes da próxima resposta */
    var next = function () { timerId = window.setTimeout(poll, STORE_OPERATION_POLL_MS); };
    if (document.visibilityState === "hidden") { next(); return; }
    refreshAllStoreOperations().then(next, next);
  };
  document.addEventListener("visibilitychange", function () { if (document.visibilityState !== "hidden") { poll(); } });
  window.addEventListener("online", poll);
  window.addEventListener("offline", function () {
    slugs.forEach(function (slug) {
      STORE_OPERATION_SEQ += 1;
      STORE_OPERATION_APPLIED[slug] = STORE_OPERATION_SEQ;
      var known = STORE_OPERATION_STATE[slug];
      STORE_OPERATION_STATE[slug] = { status: "nao_conferido", state: known && known.state };
      writeOperationIntoDemoData(slug);
    });
    STORE_OPERATION_LISTENERS.forEach(function (listener) { listener(slugs); });
  });
  poll();
}
