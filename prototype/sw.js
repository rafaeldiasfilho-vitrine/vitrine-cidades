"use strict";
/* Offline fallback, network first: online you always get the newest files (no stale app after a deploy);
   with no signal the app opens from the copy saved on the last visit. Pages only: file:// never registers it. */
var OFFLINE_CACHE_NAME = "vitrine-offline-v2";

/* Instalação atômica: o worker novo só assume depois de guardar index.html e todos os CSS/JS locais do cache novo.
   Se faltar sinal no meio, a instalação falha, o worker antigo (e o cache antigo) continuam valendo e a próxima visita online tenta de novo.
   Assim a atualização nunca apaga o cache antigo antes de o novo estar completo. */
function listCoreAssetUrls(indexHtml) {
  var urls = [];
  indexHtml.replace(/<(?:script|link)\b[^>]*?\b(?:src|href)="((?:src|styles|data)\/[^"#]+\.(?:js|css)(?:\?[^"#]*)?)"/g, function (whole, assetPath) { urls.push(new URL(assetPath, self.registration.scope).href); return whole; });
  return urls;
}
/* A página (index.html) só entra no cache depois de todos os CSS/JS que ela pede. Assim, offline, nunca sai um HTML
   sem a versão correspondente: se a atualização parar no meio, continua valendo a última versão completa. */
function shellUrl() { return new URL("./index.html", self.registration.scope).href; }
function isShellRequest(request) {
  if (request.mode !== "navigate") { return false; }
  var shellPath = new URL(shellUrl()).pathname, path = new URL(request.url).pathname;
  return path === shellPath || path === shellPath.replace(/index\.html$/, "");
}
function storeShell(offlineCache, indexResponse) {
  var indexCopy = indexResponse.clone();
  return indexResponse.text().then(function (indexHtml) {
    return Promise.all(listCoreAssetUrls(indexHtml).map(function (assetUrl) {
      return offlineCache.match(assetUrl).then(function (savedResponse) {
        if (savedResponse) { return undefined; }
        return fetch(assetUrl).then(function (assetResponse) {
          if (!assetResponse.ok) { throw new Error(assetUrl + " " + assetResponse.status); }
          return offlineCache.put(assetUrl, assetResponse);
        });
      });
    })).then(function () { return offlineCache.put(shellUrl(), indexCopy); });
  });
}
self.addEventListener("install", function (installEvent) {
  self.skipWaiting();
  installEvent.waitUntil(caches.open(OFFLINE_CACHE_NAME).then(function (offlineCache) {
    return fetch(shellUrl(), { cache: "no-cache" }).then(function (indexResponse) {
      if (!indexResponse.ok) { throw new Error("index.html " + indexResponse.status); }
      return storeShell(offlineCache, indexResponse);
    });
  }));
});
self.addEventListener("activate", function (activateEvent) {
  activateEvent.waitUntil(caches.keys().then(function (cacheNames) {
    return Promise.all(cacheNames.filter(function (cacheName) { return /^vitrine-offline-v[0-9]+$/.test(cacheName) && cacheName !== OFFLINE_CACHE_NAME; })
      .map(function (cacheName) { return caches.delete(cacheName); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (fetchEvent) {
  var request = fetchEvent.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) { return; }
  if (isShellRequest(request)) {
    var network = fetch(request).then(function (response) { return { response: response, copy: response.ok ? response.clone() : null }; });
    fetchEvent.respondWith(network.then(function (result) { return result.response; }, function () {
      return caches.match(shellUrl()).then(function (cachedShell) { return cachedShell || Response.error(); });
    }));
    fetchEvent.waitUntil(network.then(function (result) {
      if (!result.copy) { return undefined; }
      return caches.open(OFFLINE_CACHE_NAME).then(function (offlineCache) { return storeShell(offlineCache, result.copy); });
    }).catch(function () { /* sem rede ou arquivo faltando: mantém a última versão completa */ }));
    return;
  }
  fetchEvent.respondWith(fetch(request).then(function (networkResponse) {
    if (networkResponse && networkResponse.ok) {
      var responseCopy = networkResponse.clone();
      caches.open(OFFLINE_CACHE_NAME).then(function (offlineCache) { offlineCache.put(request, responseCopy); });
    }
    if (networkResponse.status >= 500 || networkResponse.status === 404) {
      return caches.match(request).then(function (savedResponse) { return savedResponse || networkResponse; });
    }
    return networkResponse;
  }).catch(function () {
    return caches.match(request, { ignoreSearch: request.mode === "navigate" }).then(function (cachedResponse) {
      if (cachedResponse) { return cachedResponse; }
      if (request.mode === "navigate") { return caches.match("./index.html", { ignoreSearch: true }); }
      return Response.error();
    });
  }));
});
