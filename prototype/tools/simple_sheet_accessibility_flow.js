"use strict";
/* Chromium regression: live status, keyboard focus and reload in retail/service sheets.
   Local file only, block external destinations, fake clipboard, never click a contact. */
const { launchOffline } = require("./offline_browser.js");
const { chromium } = require("playwright");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const url = pathToFileURL(path.resolve(__dirname, "..", "index.html")).href;
let passed = 0, failed = 0;
function check(ok, label) {
  console.log((ok ? "PASS " : "FAIL ") + label); ok ? passed++ : failed++;
}
(async () => {
  const browser = await launchOffline(chromium, { executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (const width of [320, 390, 1280]) for (const colorScheme of ["light", "dark"]) {
      const label = width + " " + colorScheme + ": ";
      const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme, reducedMotion: "reduce" });
      try {
        await context.route("**/*", route => /^(file:|data:)/.test(route.request().url()) ? route.continue() : route.abort());
        await context.addInitScript(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.resolve() } }));
        const page = await context.newPage();
        const errors = []; page.on("pageerror", error => errors.push(error.message));
        const client = await context.newCDPSession(page);
        const state = () => page.evaluate(() => ({
          hash: location.hash, marker: history.state?.simpleSheetId || null,
          dialogs: document.querySelectorAll(".sheet-overlay").length, active: document.activeElement?.outerHTML || "",
          inert: document.getElementById("toast-message")?.inert,
          backdropInert: document.querySelector(".page-backdrop")?.inert,
          toast: document.getElementById("toast-message")?.textContent
        }));
        const statusInAX = async () => {
          const { root } = await client.send("DOM.getDocument");
          const { nodeId } = await client.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#toast-message" });
          const { nodes } = await client.send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false });
          return nodes.some(node => !node.ignored && node.role?.value === "status");
        };
        async function openStore(slug) {
          await page.goto(url + "#/");
          await page.waitForSelector(".home-awning");
          await page.evaluate(s => { location.hash = "#/loja/" + s; }, slug);
          await page.waitForSelector('[data-route-name="loja"]');
        }
        async function backAndCheckHome() {
          await page.evaluate(() => history.back());
          await page.waitForFunction(() => location.hash === "#/", null, { timeout: 1800 }).catch(() => {});
          return (await state()).hash === "#/";
        }
        async function waitForOrphanRecovery() {
          await page.waitForFunction(() => !history.state?.simpleSheetId, null, { timeout: 1800 }).catch(() => {});
          return !(await state()).marker;
        }
        await openStore("bazar-da-neide-demo");
        await page.locator("[data-retail-product-slug]").first().click();
        await page.waitForSelector("#retail-title");
        let snap = await state();
        check(snap.dialogs === 1 && snap.backdropInert, label + "retail sheet; background inert");
        check(!snap.inert, label + "status region not inert");
        for (const select of await page.locator("[data-variation-name]").all()) {
          await select.selectOption(await select.locator("option").nth(1).getAttribute("value"));
        }
        await page.locator("#retail-name").fill("Cliente fictício");
        await page.locator("#retail-make").click();
        await page.locator("#retail-copy").click();
        await page.waitForFunction(() => document.getElementById("toast-message").textContent === "Mensagem copiada.");
        check(await statusInAX(), label + "copy status in Chromium accessibility tree");
        await page.keyboard.press("Escape");
        await page.waitForSelector("#retail-title", { state: "detached" });
        check((await state()).active.includes("data-retail-product-slug"), label + "focus returns");
        await page.locator("[data-retail-product-slug]").first().click();
        await page.waitForSelector("#retail-title");
        await page.reload();
        await page.waitForSelector("[data-retail-product-slug]");
        check(await waitForOrphanRecovery() && (await state()).dialogs === 0, label + "reload returns to underlying page");
        check(await backAndCheckHome(), label + "one Back reaches home after reload");
        await openStore("rd-engenharia");
        const detail = await page.locator("[data-service-detail]").all();
        let sampleFound = false;
        for (const button of detail) {
          await button.click(); await page.waitForSelector("#profile-sheet-title");
          if (await page.locator("#profile-sheet-sample").count()) { sampleFound = true; break; }
          await page.keyboard.press("Escape"); await page.waitForSelector("#profile-sheet-title", { state: "detached" });
        }
        check(sampleFound, label + "RD detail with sample");
        if (sampleFound) {
          await page.locator("#profile-sheet-sample").click(); await page.waitForSelector("#sample-sheet-title");
          check((await state()).dialogs === 2 && !(await state()).inert, label + "nested sheet status remains active");
          await page.keyboard.press("Escape"); await page.waitForSelector("#sample-sheet-title", { state: "detached" });
          check((await state()).active.includes("profile-sheet-sample"), label + "nested focus returns");
          await page.locator("#profile-sheet-sample").click(); await page.waitForSelector("#sample-sheet-title");
          await page.reload(); await page.waitForSelector("[data-service-detail]");
          check(await waitForOrphanRecovery() && (await state()).dialogs === 0, label + "nested reload removes both orphan entries");
          check(await backAndCheckHome(), label + "one Back reaches home after nested reload");
        }
        await openStore("studio-da-bia-demo");
        await page.locator("[data-service-slug]").first().click(); await page.waitForSelector("#service-close");
        check(!(await state()).inert, label + "service status remains active");
        await page.keyboard.press("Tab");
        check((await state()).active.includes("service-"), label + "service keyboard focus");
        await page.keyboard.press("Escape"); await page.waitForSelector("#service-close", { state: "detached" });
        check((await state()).active.includes("data-service-slug"), label + "service focus returns");
        check(!errors.length, label + "no page errors");
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
  console.log(JSON.stringify({ passed, failed }));
  if (failed) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 2; });
