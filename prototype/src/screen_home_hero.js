"use strict";
/* Home blue top: the context highlights from pickHomeHighlights (home_context_logic.js), one at a time. They turn every
   6 s, pause under a finger or the mouse, while the tab is hidden or on "Pausar", and never turn by themselves with
   reduced motion. Only changes the person makes are announced (aria-live). */

var HOME_HERO_TURN_MS = 6000;
var HOME_HERO_TICK_MS = 100;

function buildHomeHeroSentenceHtml(highlight) {
  return highlight.sentenceParts.map(function (part) {
    return part.isHighlighted ? '<mark class="hc-mark">' + escapeHtmlText(part.text) + "</mark>" : escapeHtmlText(part.text);
  }).join("");
}

function buildHomeHeroActionHtml(highlight) {
  if (highlight.isDemoCall) { return '<button type="button" class="hc-primary" data-demo-call>' + escapeHtmlText(highlight.actionLabel) + "</button>"; }
  if (!highlight.actionRoute) { return ""; }
  return '<a class="hc-primary" href="' + escapeHtmlText(highlight.actionRoute) + '">' + escapeHtmlText(highlight.actionLabel) + "</a>";
}

function buildHomeHeroSlideHtml(highlight) {
  var business = findDemoBusinessBySlug(highlight.businessSlug) || {};
  return '<div class="hc-slide-text"><span class="hc-reason">' + escapeHtmlText(highlight.reasonText) + "</span>" +
    '<p class="hc-sentence">' + buildHomeHeroSentenceHtml(highlight) + "</p>" +
    '<div class="hc-actions">' + buildHomeHeroActionHtml(highlight) +
    '<button type="button" class="hc-skip" data-hero-skip>Agora não</button></div></div>' +
    '<div class="hc-art" aria-hidden="true"><span class="hc-art-square" style="background:' + pickHomeStorePastel(business) + '">' +
    escapeHtmlText(buildHomeStoreInitials(business.businessName)) + '</span><span class="hc-art-tag">' + escapeHtmlText(highlight.tagText) + "</span></div>";
}

function buildHomeHeroHtml(highlights) {
  var bars = highlights.map(function (highlight, index) { return '<span class="hc-bar" data-bar-index="' + index + '"><i></i></span>'; }).join("");
  var hasMany = highlights.length > 1;
  return '<section class="hc-hero" aria-roledescription="carrossel" aria-label="Destaques de agora">' +
    '<div class="hc-top-row">' + buildCitySelectorButtonHtml() +
    '<a class="hc-bell" href="#/meus-pedidos" aria-label="Avisos"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg></a></div>' +
    '<h1 class="hc-title">Vitrine de ' + escapeHtmlText(DEMO_CITY.cityName) + "</h1>" +
    (hasMany ? '<div class="hc-bars" aria-hidden="true">' + bars + "</div>" : "") +
    '<div class="hc-stage" id="hc-stage" aria-roledescription="destaque">' + (highlights.length ? buildHomeHeroSlideHtml(highlights[0]) : "") + "</div>" +
    (hasMany ? '<div class="hc-controls">' +
      '<button type="button" class="hc-arrow" data-hero-step="-1" aria-label="Destaque anterior"><span aria-hidden="true">‹</span></button>' +
      '<button type="button" class="hc-pause" id="hc-pause" aria-pressed="false">Pausar</button>' +
      '<button type="button" class="hc-arrow" data-hero-step="1" aria-label="Próximo destaque"><span aria-hidden="true">›</span></button></div>' : "") +
    '<p class="visually-hidden" aria-live="polite" id="hc-live"></p></section>';
}

function wireHomeHero(screenRootElement, highlights) {
  var heroElement = screenRootElement.querySelector(".hc-hero");
  var stageElement = screenRootElement.querySelector("#hc-stage");
  if (!heroElement || !stageElement || highlights.length === 0) { return; }
  var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var state = { index: 0, elapsedMs: 0, userPaused: false, pointerPaused: false };
  var bars = Array.prototype.slice.call(heroElement.querySelectorAll(".hc-bar i"));
  var pauseButton = heroElement.querySelector("#hc-pause");

  function paintBars() {
    bars.forEach(function (bar, barIndex) {
      var fill = barIndex < state.index ? 1 : (barIndex === state.index ? (reducedMotion ? 1 : state.elapsedMs / HOME_HERO_TURN_MS) : 0);
      bar.style.transform = "scaleX(" + Math.min(1, fill) + ")";
    });
  }
  function showHighlight(newIndex, isUserChange) {
    state.index = (newIndex + highlights.length) % highlights.length;
    state.elapsedMs = 0;
    stageElement.innerHTML = buildHomeHeroSlideHtml(highlights[state.index]);
    paintBars();
    if (isUserChange) {
      screenRootElement.querySelector("#hc-live").textContent = "Destaque " + (state.index + 1) + " de " + highlights.length + ": " +
        highlights[state.index].sentenceParts.map(function (part) { return part.text; }).join("");
    }
  }
  heroElement.addEventListener("click", function (clickEvent) {
    var stepButton = clickEvent.target.closest("[data-hero-step]");
    if (stepButton) { showHighlight(state.index + Number(stepButton.getAttribute("data-hero-step")), true); return; }
    if (clickEvent.target.closest("[data-hero-skip]")) { showHighlight(state.index + 1, true); }
  });
  if (pauseButton) {
    if (reducedMotion) { pauseButton.hidden = true; }
    pauseButton.addEventListener("click", function () {
      state.userPaused = !state.userPaused;
      pauseButton.setAttribute("aria-pressed", String(state.userPaused));
      pauseButton.textContent = state.userPaused ? "Continuar" : "Pausar";
    });
  }
  stageElement.addEventListener("pointerenter", function () { state.pointerPaused = true; });
  stageElement.addEventListener("pointerleave", function () { state.pointerPaused = false; });
  var touchStartX = null;
  stageElement.addEventListener("touchstart", function (touchEvent) { state.pointerPaused = true; touchStartX = touchEvent.touches[0].clientX; }, { passive: true });
  stageElement.addEventListener("touchend", function (touchEvent) {
    state.pointerPaused = false;
    var deltaX = touchStartX === null ? 0 : touchEvent.changedTouches[0].clientX - touchStartX;
    touchStartX = null;
    if (Math.abs(deltaX) > 40 && highlights.length > 1) { showHighlight(state.index + (deltaX < 0 ? 1 : -1), true); }
  }, { passive: true });
  paintBars();
  if (reducedMotion || highlights.length < 2) { return; }
  var tickTimer = window.setInterval(function () {
    if (state.userPaused || state.pointerPaused || document.hidden) { return; }
    state.elapsedMs += HOME_HERO_TICK_MS;
    if (state.elapsedMs >= HOME_HERO_TURN_MS) { showHighlight(state.index + 1, false); } else { paintBars(); }
  }, HOME_HERO_TICK_MS);
  registerRouteCleanup(function () { window.clearInterval(tickTimer); });
}
