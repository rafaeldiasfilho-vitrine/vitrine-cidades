"use strict";
/* Compartilhar no piloto P1: com navigator.share (stub) abre o menu do aparelho com texto sem pedido; sem ele, pede
   confirmação antes do WhatsApp, sem número de destinatário. Nada é aberto nem enviado.
   Uso, dentro de prototype/:  node tools/pilot_share_flow.js [pasta-do-app] */
const { chromium } = require("playwright");
const path = require("node:path");
const { serveApp } = require("./pilot_server");

const appFolder = path.resolve(process.argv[2] || path.join(__dirname, ".."));
const TREVO = "lanchonete-do-trevo-demo";
const ORDER_WORDS = /pedido|pedir|peça|aberto agora|abertos? agora/i;
const failures = [];
function check(ok, label, detail) { if (!ok) { failures.push(label + (detail ? " — " + detail : "")); } console.log((ok ? "ok    " : "FALHA ") + label + (ok || !detail ? "" : " — " + detail)); }

(async () => {
  const { server, origin } = await serveApp(appFolder);
  const browser = await chromium.launch();
  for (const mode of ["com navigator.share", "sem navigator.share", "navigator.share falha"]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", locale: "pt-BR", reducedMotion: "reduce" });
    await context.addInitScript((shareMode) => {
      window.__shared = [];
      const share = shareMode === "sem navigator.share" ? undefined : (payload) => {
        window.__shared.push(payload);
        return shareMode === "navigator.share falha" ? Promise.reject(new DOMException("negado", "NotAllowedError")) : Promise.resolve();
      };
      Object.defineProperty(Navigator.prototype, "share", { configurable: true, value: share });
    }, mode);
    const popups = [];
    await context.route("**/*", (route) => (route.request().url().startsWith(origin) ? route.continue() : route.abort()));
    const page = await context.newPage();
    context.on("page", (other) => popups.push(other.url()));

    /* Loja e categoria pelo toque na tela; produto injetado, porque no piloto a janela do produto não abre. */
    const surfaces = [
      { name: "loja", hash: "#/loja/" + TREVO, selector: "#store-share-button" },
      { name: "categoria", hash: "#/categoria/lanchonetes", selector: ".category-share-row a" },
      { name: "produto (injetado)", hash: "#/loja/" + TREVO, selector: "#injected-share a", inject: true }
    ];
    for (const surface of surfaces) {
      const label = mode + " / " + surface.name + ": ";
      await page.goto(origin + "/" + surface.hash);
      await page.waitForTimeout(200);
      if (surface.inject) {
        await page.evaluate((slug) => {
          const business = findDemoBusinessBySlug(slug);
          const holder = document.createElement("div");
          holder.id = "injected-share";
          holder.innerHTML = buildProductShareLinkHtml(business, business.menuSections[0].products[0]);
          document.getElementById("screen-root").prepend(holder);
          wireShareLinks(holder);
        }, TREVO);
      }
      /* O botão da loja fica dentro de "Sobre a loja": abre como a pessoa abriria. */
      const about = page.locator("details.store-about:not([open]) > summary");
      if (surface.name === "loja" && (await about.count())) { await about.first().click(); }
      const link = page.locator(surface.selector).first();
      if (!(await link.count())) { check(false, label + "botão de compartilhar existe"); continue; }
      const href = await link.getAttribute("href");
      const before = await page.evaluate(() => window.__shared.length);
      await link.click();
      await page.waitForTimeout(200);
      const shared = await page.evaluate((from) => window.__shared.slice(from), before);
      const dialog = await page.locator(".pilot-exit").count();
      const fallbackText = decodeURIComponent((href.split("?text=")[1] || ""));
      check(/^https:\/\/wa\.me\/\?text=/.test(href), label + "fallback sem destinatário", href.slice(0, 40));
      check(!ORDER_WORDS.test(fallbackText), label + "texto do fallback sem pedido", JSON.stringify(fallbackText));
      if (mode === "com navigator.share") {
        check(shared.length === 1 && dialog === 0, label + "menu nativo, sem aviso", "chamadas " + shared.length + ", avisos " + dialog);
        const payload = shared[0] || {};
        check(Boolean(payload.text) && !ORDER_WORDS.test(payload.title + " " + payload.text) && /^https:\/\//.test(payload.url || ""), label + "conteúdo nativo sem pedido", JSON.stringify(payload));
      } else {
        check(dialog === 1, label + "aviso antes de sair", "avisos " + dialog);
        check(mode === "sem navigator.share" ? shared.length === 0 : shared.length === 1, label + "chamadas do menu nativo", String(shared.length));
        if (dialog) {
          check((await page.locator("#pilot-exit-continue").getAttribute("href")) === href, label + "aviso leva ao mesmo link sem número");
          await page.locator("#pilot-exit-cancel").click();
        }
      }
    }
    await page.goto(origin + "/#/loja/" + TREVO + "/x-salada");
    await page.waitForTimeout(200);
    check((await page.locator("text=Compartilhar este produto").count()) === 0, mode + " / link direto de produto não abre janela nem compartilhar de produto");
    check(popups.length === 0, mode + " / nenhuma aba externa aberta", popups.join(", "));
    await context.close();
  }
  await browser.close();
  server.close();
  console.log(failures.length ? failures.length + " falha(s)" : "tudo certo");
  process.exit(failures.length ? 1 : 0);
})();
