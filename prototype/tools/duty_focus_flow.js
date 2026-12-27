"use strict";
/* Plantão no navegador de verdade: a tela fica aberta, a escala muda e o toque em "Compartilhar" é barrado.
   O foco tem de ir ao nome de quem está de plantão agora (ou ao título, sem plantão). O teste confere o elemento
   focado pela marcação e pelo texto, não pela classe que o app usa para achá-lo: classe renomeada só no HTML falha.
   Dados fictícios, sem rede. Uso: NODE_PATH=$(npm root -g) node tools/duty_focus_flow.js */
const { launchOffline } = require("./offline_browser.js");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, devices } = require("playwright");
const { createPresentationCopy } = require("./presentation_copy.js");

const SHARE = ".duty-today-card .share-button";
const failures = [];
const check = (name, ok, detail) => { if (!ok) { failures.push(name); } console.log((ok ? "ok   " : "FALHA ") + name + (ok ? "" : " — " + detail)); };

/* Grava, como a tela do gestor faria noutra aba, uma escala com outra farmácia (ou sem plantão). Devolve o nome novo. */
function changeRoster(page, withDuty) {
  return page.evaluate((keepDuty) => {
    const roster = getActiveDutyRoster();
    const current = findPharmacyOnDutyForDate(roster, new Date()).pharmacySlug;
    const other = DEMO_PHARMACIES.find((pharmacy) => pharmacy.businessSlug !== current);
    const entries = keepDuty ? roster.entries.map((entry) => Object.assign({}, entry, { pharmacySlug: other.businessSlug })) : [];
    saveDutyRoster(Object.assign({}, roster, { entries }));
    return other.businessName;
  }, withDuty);
}

const focused = (page) => page.evaluate(() => {
  const element = document.activeElement;
  return { tag: element.tagName, text: element.textContent.trim().slice(0, 60), tabindex: element.getAttribute("tabindex") };
});

async function shareAfterRosterChange(browser, appUrl, withDuty) {
  const context = await browser.newContext(devices["iPhone 13"]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(appUrl + "#/farmacias");
  await page.waitForSelector(SHARE);
  const newName = await changeRoster(page, withDuty);
  await page.locator(SHARE).click();
  await page.waitForTimeout(300);
  const state = { focus: await focused(page), newName, pages: context.pages().length, errors };
  await context.close();
  return state;
}

(async () => {
  const work = createPresentationCopy();
  const browser = await launchOffline(chromium);
  try {
    const appUrl = "file://" + path.join(work, "index.html");
    const changed = await shareAfterRosterChange(browser, appUrl, true);
    check("outra farmácia: foco no nome de quem está de plantão agora",
      changed.focus.tag === "H2" && changed.focus.text === changed.newName && changed.focus.tabindex === "-1",
      "esperado H2 \"" + changed.newName + "\"; focado " + JSON.stringify(changed.focus));
    const none = await shareAfterRosterChange(browser, appUrl, false);
    check("sem plantão: foco no título da tela",
      none.focus.tag === "H1" && none.focus.text === "Farmácia de plantão" && none.focus.tabindex === "-1",
      "focado " + JSON.stringify(none.focus));
    for (const [label, state] of [["outra farmácia", changed], ["sem plantão", none]]) {
      check(label + ": o WhatsApp não abriu", state.pages === 1, state.pages + " páginas");
      check(label + ": sem erro na página", state.errors.length === 0, state.errors.join("; "));
    }
  } finally {
    await browser.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
  console.log(failures.length ? failures.length + " falha(s)" : "tudo certo");
  process.exit(failures.length ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(1); });
