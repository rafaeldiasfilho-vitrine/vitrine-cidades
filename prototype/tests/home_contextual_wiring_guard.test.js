"use strict";
/* Início contextual (17/12): the screen keeps the a11y and cleanup rules the spec asks for. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (relativePath) => fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");

test("hero: timer cleaned on route change, reduced motion stops auto-rotation, only user changes are announced", () => {
  const hero = read("src/screen_home_hero.js");
  assert.match(hero, /registerRouteCleanup\(function \(\) \{ window\.clearInterval\(tickTimer\); \}\)/);
  assert.match(hero, /if \(reducedMotion \|\| highlights\.length < 2\) \{ return; \}/);
  assert.match(hero, /aria-live="polite"/);
  assert.match(hero, /showHighlight\(state\.index \+ 1, false\)/, "auto-rotation passes isUserChange=false");
  assert.match(hero, /document\.hidden/);
  assert.match(hero, /aria-label="Avisos"/);
});

test("sections: list/cards choice in try/catch, 'Todas' is a modal with focus trap, Esc and Fechar", () => {
  const sections = read("src/screen_home_sections.js");
  assert.match(sections, /try \{ return window\.localStorage\.getItem/);
  assert.match(sections, /try \{ window\.localStorage\.setItem/);
  assert.match(sections, /role="dialog" aria-modal="true"/);
  assert.match(sections, /pickFocusTrapTargetIndex\(/);
  assert.match(sections, /keyEvent\.key === "Escape"/);
  assert.match(sections, />Fechar<\/button>/);
  assert.match(sections, /aria-pressed=/);
});

test("phone stylesheet has no desktop media query; desktop rules live in styles_desktop.css", () => {
  assert.doesNotMatch(read("styles/styles_home_contextual.css"), /@media/);
  const desktop = read("styles/styles_desktop.css");
  const block = desktop.slice(desktop.indexOf("@media (min-width: 960px) {"), desktop.indexOf("@media (min-width: 960px) and"));
  assert.ok(block.includes(".hc-columns { display: grid; grid-template-columns: minmax(0, 1fr) 300px;"));
  assert.match(read("index.html"), /styles_home_contextual\.css[\s\S]*styles_desktop\.css/, "desktop rules load after the phone ones");
});

test("bug 22/12 (revisão do Dot): no celular o plantão com 'Ligar' e 'Como chegar' fica logo abaixo da busca", () => {
  const home = read("src/screen_home.js");
  assert.match(home, /buildHomeSearchHtml\(\) \+ buildHomeDutySideHtml\("phone"\)/);
  assert.match(home, />Como chegar<\/a>/);
  assert.match(home, /buildGoogleMapsSearchLink\(dutyPharmacy\.addressLine\)/);
  assert.match(read("styles/styles_desktop.css"), /\.hc-duty-phone \{ display: none; \}/, "on a computer only the side card shows");
});
