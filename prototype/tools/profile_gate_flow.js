"use strict";
/* Perfis no navegador: o que o comprador e o modo real NÃO podem abrir, e o que precisa continuar funcionando.
   O servidor é simulado dentro do navegador; nada sai da máquina.
   Uso, dentro de prototype/:  node tools/profile_gate_flow.js [--capturas <pasta>] [--raiz <outra pasta prototype>] */
const { launchOffline } = require("./offline_browser.js");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const argValue = (name, fallback) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback);
const root = path.resolve(argValue("--raiz", path.join(__dirname, "..")));
const shots = argValue("--capturas", "");
const os = require("node:os");
const https = require("node:https");
const { execFileSync } = require("node:child_process");
const { createPresentationCopy, allowFileServer } = require("./presentation_copy.js");
const index = "file://" + path.join(root, "index.html");
/* A apresentação só existe na cópia local; a base antiga (--raiz) não tem a configuração. */
/* Cópia com o banco (simulado) liberado; o app do repositório continua sem servidor em qualquer host. */
function serverCopy() {
  const folder = createPresentationCopy(root);
  allowFileServer(folder);
  return "file://" + path.join(folder, "index.html");
}
const demoIndex = fs.existsSync(path.join(root, "data", "environment_config.js")) ? "file://" + path.join(createPresentationCopy(root), "index.html") : index;
const TREVO = "lanchonete-do-trevo-demo", DOCES = "doces-da-dona-cida-demo";
const BLOCKED = ["#/gestor", "#/gestor/plantao", "#/aparencia", "#/cartoes", "#/divulgar", "#/editar-loja", "#/cadastrar-loja", "#/meu-cadastro",
  "#/entrar", "#/planos", "#/sugerir"];
const OWNER = ["#/painel", "#/dono", "#/dono/" + TREVO, "#/admin", "#/administrador"];
const TABLE = ["#/mesa/" + TREVO + "/7", "#/garcom/" + TREVO];
const PUBLIC = ["#/", "#/buscar", "#/farmacias", "#/loja/" + TREVO, "#/loja/rd-engenharia", "#/ajuda", "#/privacidade", "#/seu-comercio", "#/minhas-lojas", "#/meus-pedidos"];
const BLOCKED_LINK = /^#\/(gestor|painel|dono|admin|administrador|aparencia|cartoes|divulgar|editar-loja|cadastrar-loja|meu-cadastro|entrar|planos|sugerir|mesa|garcom)\b/;
const failures = [];
let total = 0;
function check(label, ok) { total += 1; if (!ok) { failures.push(label); } }

const view = (page) => page.evaluate(() => {
  const screen = document.getElementById("screen-root");
  const visible = (element) => Boolean(element.offsetParent || element.getClientRects().length);
  return { text: screen.innerText, controls: Array.from(screen.querySelectorAll("button, input, select, textarea")).filter(visible).length,
    links: Array.from(document.querySelectorAll('a[href^="#/"]')).filter(visible).map((link) => link.getAttribute("href")) };
});

async function open(page, query, hash, base) {
  await page.goto((base || index) + query + hash);
  await page.reload();
  await page.waitForTimeout(250);
  return view(page);
}

(async () => {
  const browser = await launchOffline(chromium, Object.assign({ args: ["--ignore-certificate-errors"] }, process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}));
  const errors = [];
  async function newPage(width, scheme) {
    const context = await browser.newContext({ viewport: { width, height: width >= 960 ? 900 : 844 }, colorScheme: scheme || "light", locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
    await context.route(/^https?:\/\/(?!oasdzhpifogcohphkvyv|127\.0\.0\.1)/, (route) => route.abort());
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.clock.install({ time: new Date("2026-12-02T20:00:00-03:00") });
    return { context, page };
  }

  /* 1. Comprador, celular e computador. */
  for (const width of [390, 1280]) {
    const { context, page } = await newPage(width);
    for (const hash of BLOCKED.concat(OWNER)) {
      const seen = await open(page, "", hash);
      check(width + " comprador " + hash + " fica indisponível", /Área indisponível/.test(seen.text) && seen.controls === 0);
    }
    for (const hash of TABLE) {
      const seen = await open(page, "", hash);
      check(width + " comprador " + hash + " avisa que o QR não faz pedidos", /Este QR não faz pedidos/.test(seen.text) && seen.controls === 0);
    }
    for (const hash of PUBLIC) {
      const seen = await open(page, "", hash);
      check(width + " comprador " + hash + " abre", !/Área indisponível|Algo deu errado/.test(seen.text) && seen.text.length > 40);
      const bad = seen.links.filter((href) => BLOCKED_LINK.test(href));
      check(width + " comprador " + hash + " sem link para área fechada: " + bad.join(" "), bad.length === 0);
    }
    const help = await open(page, "", "#/ajuda");
    check(width + " ajuda sem cadastro nem entrada de lojista", !/Para quem tem loja|Sugira um estabelecimento|Informar erro|Entrar/.test(await page.evaluate(() => document.getElementById("screen-root").textContent)) && /Como faço um pedido/.test(help.text));
    const preview = await open(page, "", "#/seu-comercio");
    check(width + " seu comércio sem cadastro pendurado", /cadastro de lojas ainda não está aberto/.test(preview.text) && !/Já enviou/.test(preview.text));
    await open(page, "", "#/");
    await page.locator("#screen-root button", { hasText: "Ibirá" }).first().click();
    await page.waitForSelector(".sheet-overlay");
    check(width + " seletor de cidade abre sem convite para sugerir", !/Sugira um estabelecimento/.test(await page.locator(".sheet-overlay").innerText()));
    const store = await open(page, "", "#/loja/" + TREVO);
    check(width + " loja sem assumir perfil, avisos ou planos", !/É o dono\?|Informar erro|Tenho interesse|Loja de exemplo do plano|QR da loja/.test(await page.evaluate(() => document.getElementById("screen-root").textContent)) && store.text.length > 40);
    check(width + " loja mantém compartilhar", await page.locator("#store-share-button").count() === 1);
    check(width + " compartilhar leva o link público da loja", /cardápio/.test(decodeURIComponent(await page.locator("#store-share-button").getAttribute("href") || "")));
    await page.locator('.menu-product-row[data-product-slug="x-salada"]').first().click();
    await page.locator(".product-sheet .primary-button").click();
    await page.waitForTimeout(900);
    const bag = await open(page, "", "#/carrinho");
    check(width + " sacola recebe o produto", /X-salada/i.test(bag.text) && bag.controls > 0);
    /* Voltar do navegador depois de um endereço fechado. */
    await page.evaluate(() => { location.hash = "#/gestor"; });
    await page.waitForTimeout(300);
    await page.goBack();
    await page.waitForTimeout(400);
    check(width + " Voltar sai da tela indisponível", !/Área indisponível/.test((await view(page)).text));
    await context.close();
  }

  /* 1b. Plantão: "Informar erro" só na demonstração; escala em conflito ou não confirmada não mostra farmácia nem aviso. */
  {
    const { context, page } = await newPage(390);
    const dutyState = () => page.evaluate(() => ({ text: document.getElementById("screen-root").textContent,
      buttons: document.querySelectorAll("#screen-root [data-report-error-slug]").length, roster: JSON.stringify(getActiveDutyRoster()) }));
    for (const [profile, base, expected] of [["comprador", undefined, 0], ["apresentação", demoIndex, 1]]) {
      await open(page, "", "#/farmacias", base);
      const before = await dutyState();
      check("plantão " + profile + ": " + expected + " botão de informar erro", before.buttons === expected && /De plantão/.test(before.text));
      if (expected) {
        await page.locator("#screen-root [data-report-error-slug]").click();
        const sheet = await page.locator(".sheet-overlay").innerText();
        check("plantão " + profile + ": a janela diz que o aviso fica no aparelho", /Demonstração: o aviso fica só neste aparelho e não chega à loja/.test(sheet) && !/loja conferir/.test(sheet));
        await page.locator(".sheet-overlay input[name=report-reason]").first().check();
        await page.locator("#report-send").click();
        await page.waitForTimeout(300);
        check("plantão " + profile + ": a confirmação não promete entrega", /guardado só neste aparelho/.test(await page.locator("body").innerText()));
        check("plantão " + profile + ": o aviso não muda a escala", (await dutyState()).roster === before.roster);
      }
      for (const [name, change] of [["em conflito", "conflict"], ["não confirmada", "unconfirmed"]]) {
        await page.evaluate((kind) => {
          const roster = JSON.parse(JSON.stringify(DEMO_PHARMACY_DUTY_ROSTER));
          if (kind === "unconfirmed") { roster.isConfirmed = false; }
          else { roster.entries = roster.entries.concat(roster.entries.map((entry) => Object.assign({}, entry, { pharmacySlug: entry.pharmacySlug + "-outra" }))); }
          window.getActiveDutyRoster = () => roster;
          renderPharmacyDutyScreen(document.getElementById("screen-root"));
        }, change);
        const seen = await dutyState();
        check("plantão " + profile + " " + name + ": sem farmácia do dia nem aviso", seen.buttons === 0 && /Não vamos chutar/.test(seen.text));
      }
      await page.reload();
    }
    await context.close();
  }

  /* "#/gestor?x" cai na Início; o que vale é a tela protegida não aparecer. */
  const closed = (text) => /Área indisponível|O que você procura/.test(text) && !/Painel do gestor|Painel do dono|cartões/i.test(text);
  /* 2. Endereço, # e armazenamento não ligam a apresentação. */
  {
    const { context, page } = await newPage(390);
    await context.addInitScript(() => { try { sessionStorage.setItem("vitrine-apresentacao", "1"); localStorage.setItem("vitrine-apresentacao", "1"); } catch (e) { /* about:blank */ } });
    for (const [query, hash] of [["?apresentacao=1", "#/gestor"], ["?presentation=1&apresentacao=true", "#/painel"], ["", "#/gestor?apresentacao=1"],
      ["", "#/dono/" + TREVO + "?apresentacao=1"], ["?servidor=0&apresentacao=1", "#/cartoes"]]) {
      const seen = await open(page, query, hash);
      check("sem host liberado, " + query + hash + " continua fechado", closed(seen.text));
      await page.reload(); await page.waitForTimeout(250);
      check("sem host liberado, " + query + hash + " continua fechado ao recarregar", closed((await view(page)).text));
    }
    const other = await context.newPage();
    await other.goto(index + "?apresentacao=1#/gestor"); await other.waitForTimeout(250);
    check("aba nova com parâmetro e marca antiga continua fechada", /Área indisponível/.test((await view(other)).text));
    /* Aba clonada por window.open: herda o armazenamento da sessão, e continua fechada. */
    const [clone] = await Promise.all([context.waitForEvent("page"), page.evaluate(() => { window.open(location.href.split("#")[0] + "#/gestor"); })]);
    await clone.waitForLoadState(); await clone.waitForTimeout(300);
    check("aba clonada continua fechada", /Área indisponível/.test((await view(clone)).text));
    await context.close();
  }

  /* 3. Cópia local com a apresentação liberada: a demonstração continua inteira. */
  {
    const { context, page } = await newPage(390);
    for (const hash of BLOCKED.concat(OWNER, TABLE).filter((value) => value !== "#/meu-cadastro")) {
      const seen = await open(page, "", hash, demoIndex);
      check("apresentação " + hash + " abre", !/Área indisponível|Este QR não faz pedidos|Algo deu errado/.test(seen.text));
    }
    check("cópia local de demonstração não liga o servidor", !/Área indisponível/.test((await open(page, "?servidor=1", "#/gestor", demoIndex)).text) && await page.locator("#server-mode-banner").count() === 0);
    await context.close();
  }

  /* 4. Comprador sem servidor: nenhum pedido pode parecer recebido. */
  for (const width of [390, 1280]) {
    const { context, page } = await newPage(width);
    await open(page, "", "#/loja/" + TREVO);
    await page.locator('.menu-product-row[data-product-slug="x-salada"]').first().click();
    await page.locator(".product-sheet .primary-button").click();
    await page.waitForTimeout(900);
    await page.evaluate(() => { location.hash = "#/carrinho"; });
    await page.waitForSelector("#checkout-name-input");
    check(width + " sacola não promete pedido pelo app", !/pedido pelo app|pelo app ou na mensagem/i.test((await view(page)).text));
    await page.fill("#checkout-name-input", "Pessoa Teste");
    await page.getByText("Retirada", { exact: true }).first().click();
    await page.locator("#screen-root select:has(option[value=\"Pix\"])").first().selectOption("Pix");
    await page.click("#generate-order-button");
    await page.waitForTimeout(900);
    let seen = await view(page);
    check(width + " envio oferece só WhatsApp", /Enviar no WhatsApp/.test(seen.text) && !/Pedir pelo app|Painel do dono|recebeu/i.test(seen.text) && /ainda não chega à loja/.test(seen.text));
    check(width + " envio sem botão de pedido pelo app", await page.locator("[data-send-app]").count() === 0);
    const action = await page.evaluate((slug) => ({ code: beginSendStepByApp(slug).code, saved: loadAppOrders().length }), TREVO);
    check(width + " a ação também recusa e não grava pedido", action.code === "ERROR_APP_ORDER_UNAVAILABLE" && action.saved === 0);
    /* Abrir a mensagem, voltar sem marcar e só então marcar: os textos não podem confundir abrir com enviar. */
    await page.locator("a.whatsapp-send-button").first().click();
    await page.waitForSelector(".whatsapp-bubble");
    if (await page.locator("#demo-number-input").count()) {
      await page.fill("#demo-number-input", "17 99999 9999");
      await page.click("#demo-number-form button[type=submit]");
      await page.waitForSelector("#mark-sent-button");
    }
    await page.evaluate(() => { location.hash = "#/enviar"; });
    await page.waitForSelector(".send-step");
    seen = await view(page);
    check(width + " voltar sem marcar não conta como enviado e mantém a sacola", /0 de 1/.test(seen.text) && await page.evaluate(() => CURRENT_CART_STATE.items.length) === 1 && !/WhatsApp aberto|como enviado no WhatsApp/.test(seen.text));
    await page.locator("a.whatsapp-send-button").first().click();
    await page.click("#mark-sent-button");
    await page.waitForSelector(".send-step.is-sent");
    seen = await view(page);
    check(width + " marcado aparece como marcado, não como aberto", /Você marcou como enviado no WhatsApp/.test(seen.text) && !/WhatsApp aberto|Mensagens abertas/.test(seen.text) && /não sabe se a loja recebeu/.test(seen.text));
    check(width + " rodapé do envio preserva a exceção da RD", /menos os da RD Engenharia/.test(seen.text));
    /* Pedido antigo, guardado neste aparelho pelo app publicado: não pode parecer a caminho. */
    await page.evaluate((slug) => {
      const now = Date.now();
      localStorage.setItem("vitrine-demo-app-orders-v2", JSON.stringify([{ orderCode: "A1B2", businessSlug: slug, businessName: "Lanchonete do Trevo", placedAtMs: now, updatedAtMs: now,
        status: "on_the_way", statusHistory: [{ status: "sent", atMs: now }, { status: "on_the_way", atMs: now }], cancelReasonText: "", items: [{ productSlug: "x-salada", productName: "X-salada", quantity: 1, detailText: "", unitPriceCents: 1800, totalCents: 1800 }], totalCents: 1800, deliveryFeeCents: 0,
        isFeeToAgree: false, deliveryMode: "delivery", deliveryAddressLine: "Rua de Teste, 1", deliveryReferenceText: "", paymentMethodName: "Pix", changeForCents: null,
        orderWhenText: "", orderNoteText: "", customerName: "Pessoa Teste" }]));
    }, TREVO);
    const stored = await page.evaluate(() => loadAppOrders().length);
    check(width + " o pedido antigo de teste foi lido", stored === 1);
    for (const hash of ["#/meus-pedidos", "#/pedido/A1B2"]) {
      seen = await open(page, "", hash);
      check(width + " pedido antigo em " + hash + " não parece recebido", /Só neste aparelho/.test(seen.text) && !/Saiu para entrega|Recebido pela loja|Painel do dono|enviado às/.test(seen.text));
    }
    seen = await open(page, "", "#/farmacias");
    check(width + " plantão abre sem pedido nem área fechada", /Plantão/i.test(seen.text) && !/Pedir|sacola/i.test(seen.text) && !seen.links.some((href) => BLOCKED_LINK.test(href)));
    for (const [slug, expected] of [[TREVO, /cardápio/], ["rd-engenharia", /serviços/]]) {
      await open(page, "", "#/loja/" + slug);
      const href = decodeURIComponent(await page.locator("#screen-root a[href*='wa.me/?text']").first().getAttribute("href").catch(() => "") || "");
      check(width + " compartilhar " + slug + " fala do ramo e não leva parâmetro de demonstração", expected.test(href) && !/apresentacao/.test(href));
    }
    await context.close();
  }

  /* 5. Publicado em servidor local, com o trabalhador offline: recarga e sem sinal continuam fechados. */
  if (demoIndex !== index) {
    const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png" };
    const keys = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-perfis-"));
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(keys, "k.pem"), "-out", path.join(keys, "c.pem"), "-days", "1", "-subj", "/CN=127.0.0.1"], { stdio: "ignore" });
    const server = https.createServer({ key: fs.readFileSync(path.join(keys, "k.pem")), cert: fs.readFileSync(path.join(keys, "c.pem")) }, (request, response) => {
      const relative = decodeURIComponent(new URL(request.url, "http://x").pathname).replace(/^\/+/, "") || "index.html";
      const file = path.join(root, relative);
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { response.writeHead(404); response.end(); return; }
      response.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
      response.end(fs.readFileSync(file));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = "https://127.0.0.1:" + server.address().port + "/index.html";
    const { context, page } = await newPage(390);
    await page.goto(base);
    const ready = await page.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise((r) => setTimeout(() => r(false), 8000))]));
    await page.reload(); await page.waitForTimeout(1500);
    check("trabalhador offline instalado e no comando", ready && await page.evaluate(() => Boolean(navigator.serviceWorker.controller)));
    check("servidor local não é host liberado", /Área indisponível/.test((await open(page, "?apresentacao=1", "#/gestor", base)).text));
    server.closeAllConnections(); server.close();
    const offline = await open(page, "?apresentacao=1", "#/gestor", base);
    check("sem sinal, do cache, continua fechado", /Área indisponível/.test(offline.text));
    check("sem sinal, a Início abre", /O que você procura/.test((await open(page, "", "#/", base)).text));
    await context.close();
  }

  /* 5b. No app do repositório (sem host listado), o pedido de modo servidor não liga nada. */
  {
    const { context, page } = await newPage(390);
    const before = browser.egress.blocked.length;
    const seen = await open(page, "?servidor=1", "#/dono/" + TREVO);
    check("sem host liberado, ?servidor=1 não abre o banco", /Área indisponível/.test(seen.text) && await page.locator("#server-mode-banner, #inbox-signin").count() === 0);
    check("sem host liberado, nada é pedido ao banco", !browser.egress.blocked.slice(before).some((url) => /supabase/.test(url)));
    await context.close();
  }
  const liveIndex = serverCopy();

  /* 6. Modo real, com banco simulado: conta A é dona só do Trevo. */
  for (const width of [390, 1280]) {
    const { context, page } = await newPage(width);
    let memberOf = [TREVO];
    await context.route(/oasdzhpifogcohphkvyv/, (route) => {
      const url = route.request().url();
      const body = /auth\/v1/.test(url) ? { access_token: "t", refresh_token: "r", expires_in: 3600 }
        : /membros/.test(url) ? memberOf.map((slug) => ({ lojas: { slug } })) : [];
      route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify(body) });
    });
    for (const hash of BLOCKED) {
      const seen = await open(page, "?servidor=1&apresentacao=1", hash, liveIndex);
      check(width + " real " + hash + " fica indisponível mesmo com apresentação", /Área indisponível/.test(seen.text) && seen.controls === 0);
    }
    for (const hash of TABLE) {
      check(width + " real " + hash + " não faz pedido", /Este QR não faz pedidos/.test((await open(page, "?servidor=1", hash, liveIndex)).text));
    }
    const DEMO = /Pedidos entregues hoje|Meta da semana|Histórico de pedidos|R\$\s|Pedidos de mesa|Fechado hoje|Acabou algum/;
    let seen = await open(page, "?servidor=1", "#/dono/" + TREVO, liveIndex);
    check(width + " real sem conta: só a entrada da loja", /Entrar/.test(seen.text) && !DEMO.test(seen.text) && await page.locator("#inbox-signin").count() === 1);
    await page.fill('#inbox-signin [name="email"]', "a@exemplo.test");
    await page.fill('#inbox-signin [name="password"]', "senha-de-teste");
    await page.click("#inbox-signin button");
    await page.waitForTimeout(600);
    seen = await view(page);
    check(width + " real conta A: caixa do Trevo, sem número inventado", /Nenhum pedido aberto/.test(seen.text) && !DEMO.test(seen.text) && await page.locator(".cash-tape").count() === 0);
    for (const hash of OWNER) {
      const again = await open(page, "?servidor=1", hash, liveIndex);
      check(width + " real " + hash + " sem demonstração", /Pedidos da loja/.test(again.text) && !DEMO.test(again.text));
    }
    seen = await open(page, "?servidor=1", "#/dono/" + DOCES, liveIndex);
    check(width + " real loja B: sem acesso e sem controles da loja", /não tem acesso/.test(seen.text) && !DEMO.test(seen.text) && !/Aceitar|Saiu para/.test(seen.text));
    seen = await open(page, "?servidor=1", "#/dono/oficina-inexistente", liveIndex);
    check(width + " real loja fora do servidor: indisponível", /Área indisponível/.test(seen.text));
    /* Recibo de quem compra, com o servidor ligado: sem convite para a tela da loja. */
    await open(page, "?servidor=1", "#/", liveIndex);
    await page.evaluate((slug) => {
      const now = Date.now();
      const order = { orderCode: "A1B2", businessSlug: slug, businessName: "Lanchonete do Trevo", placedAtMs: now, updatedAtMs: now,
        status: "sent", statusHistory: [{ status: "sent", atMs: now }], cancelReasonText: "", items: [{ productSlug: "x-salada", productName: "X-salada", quantity: 1, detailText: "", unitPriceCents: 1800, totalCents: 1800 }], totalCents: 1800, deliveryFeeCents: 0,
        isFeeToAgree: false, deliveryMode: "delivery", deliveryAddressLine: "Rua de Teste, 1", deliveryReferenceText: "", paymentMethodName: "Pix", changeForCents: null,
        orderWhenText: "", orderNoteText: "", customerName: "Pessoa Teste" };
      window.findAppOrderByCode = () => order; /* a caixa do servidor simulado vem vazia */
      renderAppOrderTrackScreen(document.getElementById("screen-root"), "A1B2");
    }, TREVO);
    seen = await view(page);
    check(width + " recibo com servidor sem convite para a tela da loja: " + seen.text.slice(0, 40), /A1B2|Lanchonete do Trevo/.test(seen.text) && !/veja como a loja/.test(seen.text) && !seen.links.some((href) => /^#\/dono/.test(href)));
    memberOf = [];
    seen = await open(page, "?servidor=1", "#/dono/" + TREVO, liveIndex);
    check(width + " real acesso revogado: sem acesso", /não tem acesso/.test(seen.text));
    memberOf = [DOCES];
    seen = await open(page, "?servidor=1", "#/dono", liveIndex);
    check(width + " real outra conta cai na própria loja", /Doces/.test(seen.text) && !/não tem acesso/.test(seen.text));
    await context.close();
  }

  if (shots) {
    fs.mkdirSync(shots, { recursive: true });
    for (const width of [320, 390, 768, 960, 1024, 1280, 1440]) {
      for (const scheme of ["light", "dark"]) {
        const { context, page } = await newPage(width, scheme);
        for (const [name, hash] of [["inicio", "#/"], ["gestor-fechado", "#/gestor"], ["qr-mesa", "#/mesa/" + TREVO + "/7"], ["loja", "#/loja/" + TREVO]]) {
          await open(page, "", hash);
          check(width + " " + scheme + " " + name + " sem rolagem lateral", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
          await page.screenshot({ path: path.join(shots, name + "-" + width + "-" + scheme + ".png") });
        }
        await open(page, "?servidor=1", "#/dono", liveIndex);
        await page.screenshot({ path: path.join(shots, "real-loja-entrar-" + width + "-" + scheme + ".png") });
        await context.close();
      }
    }
  }

  /* O coletor local enxerga o que escapar do bloqueio de contexto, e nada chega à internet. */
  {
    const open = await browser.newUnguardedContext();
    const page = await open.newPage();
    await page.goto("https://canario.invalid/").catch(() => {});
    check("sem bloqueio de contexto, o pedido para no coletor local", browser.egress.sink.some((line) => /canario\.invalid/.test(line)));
    await open.close();
    const guarded = await browser.newContext();
    const other = await guarded.newPage();
    await other.goto("https://canario-bloqueado.invalid/").catch(() => {});
    check("com bloqueio, o pedido nem chega ao coletor", browser.egress.blocked.some((url) => /canario-bloqueado/.test(url)) && !browser.egress.sink.some((line) => /canario-bloqueado/.test(line)));
    await guarded.close();
  }
  await browser.close();
  check("banco de teste nunca alcançado", !browser.egress.sink.some((line) => /supabase/.test(line)));
  check("nenhum erro de página: " + errors.slice(0, 3).join(" | "), errors.length === 0);
  console.log(failures.map((label) => "FALHOU  " + label).join("\n"));
  console.log((total - failures.length) + "/" + total + " conferências ok");
  process.exit(failures.length ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(2); });
