"use strict";
/* Duas abas colocando itens na sacola ao mesmo tempo: nenhum pode sumir. Uso: node tools/bag_race_flow.js */
const path = require("path");
const { chromium } = require("playwright");
const { launchOffline } = require("./offline_browser.js");

(async () => {
  const indexUrl = "file://" + path.join(require("./presentation_copy.js").createPresentationCopy(), "index.html");
  const browser = await launchOffline(chromium, process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const context = await browser.newContext();
  const pages = [await context.newPage(), await context.newPage()];
  for (const page of pages) { await page.goto(indexUrl); }
  const PER_TAB = 60;
  let lost = 0;
  for (let round = 0; round < 3; round += 1) {
    await pages[0].evaluate(() => withCartLock(() => clearCurrentCartState()));
    await pages[0].waitForTimeout(300);
    await Promise.all(pages.map((page, tab) => page.evaluate(async ([tag, total]) => {
      const product = { productSlug: "x-salada", productName: "X-salada", priceCents: 1800 };
      for (let n = 0; n < total; n += 1) {
        await withCartLock(() => addProductToCurrentCart("lanchonete-do-trevo-demo", product, 1, [], tag + n));
        await new Promise((resolve) => setTimeout(resolve, Math.random() * 3));
      }
    }, ["aba" + tab + "-", PER_TAB])));
    await pages[0].waitForTimeout(300);
    const kept = await pages[0].evaluate(() => refreshCartFromDatabase().then(() => CURRENT_CART_STATE.items.length));
    console.log("rodada " + (round + 1) + ": " + kept + " de " + 2 * PER_TAB + " linhas");
    lost += 2 * PER_TAB - kept;
  }
  await browser.close();
  console.log(lost ? "FALHOU: " + lost + " itens sumiram" : "Nenhum item sumiu");
  process.exit(lost ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(1); });
