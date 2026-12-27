"use strict";
/* A URL com ?v= sozinha não prova integridade: um host estático pode ignorar a query e responder com outro deploy.
   O cache v3 só aceita CSS/JS com bytes verificados contra o SRI do HTML. Não reaproveita entradas não verificadas de v1/v2. */
var OFFLINE_CACHE_NAME = "vitrine-offline-v3";

/* Formato gerado por tools/asset_version_stamp.js. É data-integrity, e não integrity, porque o navegador recusa SRI em
   file:// e o app precisa abrir com duplo clique; quem confere os bytes é este worker. Um HTML sem os hashes (inclusive rollback a versão pré-v3)
   não pode ser instalado nem apresentado como versão íntegra por este worker. */
function listCoreAssets(indexHtml) {
  var assets = [];
  indexHtml.replace(/<(?:script|link)\b[^>]*?\b(?:src|href)="((?:src|styles|data)\/[^"#]+\.(?:js|css)(?:\?[^"#]*)?)"[^>]*>/g, function (tag, assetPath) {
    var match = tag.match(/ data-integrity="(sha256-[A-Za-z0-9+/]{43}=)"/);
    if (!match || !/\?v=[0-9a-f]+$/.test(assetPath)) { throw new Error("Arquivo sem integridade: " + assetPath); }
    assets.push({ url: new URL(assetPath, self.registration.scope).href, integrity: match[1] });
    return tag;
  });
  if (!assets.length) { throw new Error("HTML sem arquivos verificados"); }
  return assets;
}
function coreAssetRequest(request) {
  var url = new URL(request.url), base = new URL(self.registration.scope);
  return url.origin === base.origin && url.pathname.indexOf(base.pathname) === 0 &&
    /^(src|styles|data)\/[^/].*\.(js|css)$/.test(url.pathname.slice(base.pathname.length));
}
/* Entrega uma resposta nova, com o arquivo já lido. Repassando a resposta guardada, o Chromium às vezes cancelava scripts
   (net::ERR_ABORTED) e a primeira tela não abria (cerca de 1,5% das cargas em ensaio). A causa interna não foi identificada;
   uma resposta nova em fluxo também não falhou na revisão, então ler tudo é escolha, não necessidade demonstrada. */
async function wholeBody(response) {
  if (response.type === "error") { return response; }
  return new Response(await response.arrayBuffer(), { status: response.status, statusText: response.statusText, headers: response.headers });
}
function shellUrl() { return new URL("./index.html", self.registration.scope).href; }
function pageCacheKey(request) {
  if (request.mode !== "navigate") { return null; }
  var shell = new URL(shellUrl()), path = new URL(request.url).pathname;
  if (path === shell.pathname || path === shell.pathname.replace(/index\.html$/, "")) { return shell.href; }
  var signup = new URL("cadastro.html", self.registration.scope);
  return path === signup.pathname ? signup.href : null;
}
async function matchesIntegrity(response, integrity) {
  if (!response || !response.ok || !/^sha256-[A-Za-z0-9+/]{43}=$/.test(integrity)) { return false; }
  try {
    var digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await response.clone().arrayBuffer()));
    return "sha256-" + btoa(String.fromCharCode.apply(null, digest)) === integrity;
  } catch (error) { return false; }
}
async function getVerifiedAsset(offlineCache, assetUrl, integrity) {
  var saved = await offlineCache.match(assetUrl);
  /* Nunca regrava A com B. Se a rede não tem mais A, pode usar A guardado e comprovado. */
  if (await matchesIntegrity(saved, integrity)) { return saved; }
  var assetResponse = await fetch(assetUrl, { cache: "no-cache" });
  if (!assetResponse.ok) { throw new Error(assetUrl + " " + assetResponse.status); }
  if (!(await matchesIntegrity(assetResponse, integrity))) { throw new Error("Integridade incorreta: " + assetUrl); }
  await offlineCache.put(assetUrl, assetResponse.clone());
  return assetResponse;
}
async function storeShell(offlineCache, pageResponse, pageKey) {
  var copy = pageResponse.clone();
  var assets = listCoreAssets(await pageResponse.clone().text());
  await Promise.all(assets.map(function (asset) { return getVerifiedAsset(offlineCache, asset.url, asset.integrity); }));
  await offlineCache.put(pageKey, copy);
}
self.addEventListener("install", function (installEvent) {
  /* Só solicita assumir clientes depois que o novo cache tem a Home verificada. */
  installEvent.waitUntil(caches.open(OFFLINE_CACHE_NAME).then(async function (offlineCache) {
    var indexResponse = await fetch(shellUrl(), { cache: "no-cache" });
    if (!indexResponse.ok) { throw new Error("index.html " + indexResponse.status); }
    await storeShell(offlineCache, indexResponse, shellUrl());
    await self.skipWaiting();
  }));
});
self.addEventListener("activate", function (activateEvent) {
  activateEvent.waitUntil(caches.keys().then(function (cacheNames) {
    return Promise.all(cacheNames.filter(function (cacheName) { return /^vitrine-offline-v[0-9]+$/.test(cacheName) && cacheName !== OFFLINE_CACHE_NAME; })
      .map(function (cacheName) { return caches.delete(cacheName); }));
  }).then(function () { return self.clients.claim(); }));
});

function offlinePage(inconsistent) {
  var title = inconsistent ? "Atualização incompleta" : "Sem conexão";
  var message = inconsistent ? "Não deu para conferir todos os arquivos desta versão. Conecte-se e tente de novo." :
    "Esta página ainda não foi guardada neste aparelho. Conecte-se e tente de novo.";
  return new Response('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="color-scheme" content="light dark"><title>' + title + '</title><body style="font:1rem/1.5 system-ui,sans-serif;max-width:30rem;margin:0 auto;padding:2rem 1.25rem">' +
    '<main id="screen-root"><h1 style="font-size:1.5rem">' + title + '</h1><p>' + message + '</p>' +
    '<p>Se estiver numa mesa, chame o garçom ou peça no balcão.</p>' +
    '<p><button type="button" onclick="location.reload()" style="padding:.75rem">Tentar de novo</button></p><p><a href="./" style="display:inline-block;padding:.75rem 0">Ir para o início</a></p></main>' +
    '<script>window.vitrineLoadFailed=true;</script>',
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
async function verifiedNavigation(request, pageKey) {
  var offlineCache;
  try { offlineCache = await caches.open(OFFLINE_CACHE_NAME); } catch (error) { return offlinePage(true); }
  var response;
  try { response = await fetch(request, { cache: "no-cache" }); }
  catch (error) { return (await offlineCache.match(pageKey)) || offlinePage(false); }
  if (!response.ok) { return response; }
  try { await storeShell(offlineCache, response, pageKey); }
  catch (error) { return offlinePage(true); }
  return response;
}

self.addEventListener("fetch", function (fetchEvent) {
  var request = fetchEvent.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) { return; }
  var pageKey = pageCacheKey(request);
  if (pageKey) {
    fetchEvent.respondWith(verifiedNavigation(request, pageKey));
    return;
  }
  if (coreAssetRequest(request)) {
    fetchEvent.respondWith(caches.open(OFFLINE_CACHE_NAME).then(function (offlineCache) {
      /* Com SRI no pedido, valida os bytes. Sem (worker/browser antigo), só entradas já verificadas pelo
         storeShell/getVerifiedAsset no cache v3, nunca uma resposta arbitrária do host. */
      if (request.integrity) { return getVerifiedAsset(offlineCache, request.url, request.integrity); }
      return offlineCache.match(request.url).then(function (saved) { return saved || Response.error(); });
    }).then(wholeBody).catch(function () { return Response.error(); }));
    return;
  }
  fetchEvent.respondWith(caches.open(OFFLINE_CACHE_NAME).then(async function (offlineCache) {
    try {
      var networkResponse = await fetch(request);
      if (networkResponse && networkResponse.ok) {
        try { await offlineCache.put(request, networkResponse.clone()); } catch (error) { /* cache indisponível */ }
      }
      if (networkResponse.status >= 500 || networkResponse.status === 404) {
        return (await offlineCache.match(request)) || networkResponse;
      }
      return networkResponse;
    } catch (error) {
      var saved = await offlineCache.match(request, { ignoreSearch: request.mode === "navigate" });
      return saved || (request.mode === "navigate" ? offlinePage(false) : Response.error());
    }
  }));
});
