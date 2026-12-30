"use strict";
/* Regressão no navegador do envio da sacola (WhatsApp x app), em celular e computador, com duas lojas fictícias.
   Uso, dentro de prototype/:  node tools/whatsapp_send_flow.js   (precisa do Playwright)
   Nada sai de verdade: o WhatsApp (wa.me / whatsapp.com) é bloqueado na rede do navegador e o pedido pelo app fica só no localStorage do teste.
   Variável opcional INDEX_PATH aponta para outro index.html (usada para repetir o teste na versão-base). */
const { launchOffline } = require("./offline_browser.js");
const path = require("node:path");
const { chromium, devices } = require("playwright");

/* A demonstração só abre na cópia local descartável (presentation_copy.js). */
const indexFile = process.env.INDEX_PATH || path.join(require("./presentation_copy.js").createPresentationCopy(), "index.html");
const indexUrl = "file://" + indexFile;
const BRAZIL_CONTEXT = { locale: "pt-BR", timezoneId: "America/Sao_Paulo" };
const TREVO = "lanchonete-do-trevo-demo";
const GELADINHO = "sorveteria-geladinho-demo";
const results = [];
function check(label, condition) { results.push({ label, ok: Boolean(condition) }); console.log((condition ? "ok   " : "FALHOU ") + label); }

async function addProduct(page, storeSlug, productSlug) {
  await page.goto(indexUrl + "#/loja/" + storeSlug);
  await page.waitForSelector(".menu-product-row");
  await page.locator('.menu-product-row[data-product-slug="' + productSlug + '"]').first().click();
  await page.waitForSelector(".product-sheet");
  await page.locator(".product-sheet .primary-button").click();
  await page.waitForFunction(() => !document.querySelector(".product-sheet"), null, { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(800);
}

/* Duas lojas na sacola, formulário preenchido e tela #/enviar aberta. */
async function openSendScreen(page) {
  await page.goto(indexUrl);
  await page.waitForSelector(".storefront");
  await addProduct(page, TREVO, "x-salada");
  await addProduct(page, GELADINHO, "casquinha-mista");
  await page.evaluate(() => { location.hash = "#/carrinho"; });
  await page.waitForSelector("#checkout-name-input");
  await page.fill("#checkout-name-input", "Ana");
  await page.fill("#checkout-address-input", "Rua A, 10");
  await page.selectOption("#checkout-payment-select-" + TREVO, { index: 1 });
  await page.selectOption("#checkout-payment-select-" + GELADINHO, { index: 1 });
  await page.click("#generate-order-button");
  await page.waitForSelector(".send-step");
  await page.waitForTimeout(1300); /* as comandas terminam de "imprimir" */
}

const bagSlugs = (page) => page.evaluate(() => Array.from(new Set(CURRENT_CART_STATE.items.map((cartItem) => cartItem.businessSlug))).sort().join(","));
const sentCount = (page) => page.evaluate(() => ORDER_SEND_BATCH ? ORDER_SEND_BATCH.steps.filter((sendStep) => sendStep.status === "sent").length : -1);
const appOrderCount = (page) => page.evaluate(() => loadAppOrders().length);
const BOTH = [GELADINHO, TREVO].sort().join(",");

async function openWhatsappMessage(page, storeSlug) {
  await page.evaluate((slug) => { location.hash = "#/pedido-gerado/" + slug; }, storeSlug);
  await page.waitForSelector(".whatsapp-bubble");
  if (await page.locator("#demo-number-input").count()) {
    await page.fill("#demo-number-input", "17 99999 9999");
    await page.click("#demo-number-form button[type=submit]");
    await page.waitForSelector("a.whatsapp-send-button");
  }
}

/* A comanda já marcada, em cada largura e tema: nada rola para o lado, o selo e a hora ficam dentro do papel,
   o texto aparece inteiro e a hora continua legível (contraste AA). */
async function checkSentReceipt(page, tag, storeSlug) {
  const original = page.viewportSize();
  /* A pílula das abas parada onde estava no computador (o aviso de resize ainda não rodou) não pode alargar a página. */
  await page.setViewportSize({ width: 320, height: 844 });
  await page.waitForTimeout(400);
  const staleWidth = await page.evaluate(() => {
    const pill = document.querySelector(".nav-pill"), previous = pill.style.transform, transition = pill.style.transition;
    pill.style.transition = "none"; pill.style.transform = "translateX(900px)";
    const width = document.documentElement.scrollWidth;
    pill.style.transform = previous; pill.style.transition = transition;
    return width;
  });
  check(tag + "indicador das abas fora do lugar não cria rolagem lateral em 320 px", staleWidth <= 320);
  for (const width of [320, 360, 390, 412, 1280]) {
    for (const scheme of ["light", "dark"]) {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ colorScheme: scheme });
      await page.waitForTimeout(250);
      const measured = await page.evaluate((slug) => {
        const paper = document.querySelector('.send-step[data-step-slug="' + slug + '"]');
        const chip = paper.querySelector(".send-chip-done"), time = paper.querySelector(".receipt-code");
        const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        const rgba = (color) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); return canvas.getImageData(0, 0, 1, 1).data; };
        const luminance = (color) => [0, 1, 2].reduce((sum, i) => { const v = color[i] / 255; return sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); }, 0);
        const contrast = (element) => {
          let node = element;
          while (node && rgba(getComputedStyle(node).backgroundColor)[3] < 255) { node = node.parentElement; }
          const a = luminance(rgba(getComputedStyle(element).color)), b = luminance(rgba(getComputedStyle(node || document.body).backgroundColor));
          return Math.round((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) * 100) / 100;
        };
        const paperBox = paper.getBoundingClientRect();
        const fits = (element) => { const box = element.getBoundingClientRect(); return box.left >= paperBox.left - 0.5 && box.right <= paperBox.right + 0.5 && element.scrollWidth <= element.clientWidth + 1; };
        return { pageWidth: document.documentElement.scrollWidth, chipFits: fits(chip), timeFits: fits(time), chipText: chip.innerText.replace(/\s+/g, " "), timeText: time.innerText,
          chipContrast: contrast(chip), timeContrast: contrast(time) };
      }, storeSlug);
      console.log("     medida " + width + " " + scheme + ": " + JSON.stringify(measured));
      check(tag + "comanda marcada em " + width + " px (" + scheme + "): sem rolagem lateral, selo e hora dentro, texto inteiro e legível",
        measured.pageWidth <= width && measured.chipFits && measured.timeFits && measured.chipText === "✓ Você marcou como enviado no WhatsApp" &&
        /^às \d\d:\d\d$/.test(measured.timeText) && measured.chipContrast >= 4.5 && measured.timeContrast >= 4.5);
    }
  }
  await page.setViewportSize(original);
  await page.emulateMedia({ colorScheme: null });
}

async function runScenarios(label, contextOptions) {
  const browser = await launchOffline(chromium, process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const context = await browser.newContext({ ...contextOptions, ...BRAZIL_CONTEXT, permissions: ["clipboard-read", "clipboard-write"] });
  const blockedRequests = [];
  await context.route(/(wa\.me|whatsapp\.com)/, (route) => { blockedRequests.push(route.request().url()); route.abort(); });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (pageError) => pageErrors.push(pageError.message));
  await page.clock.install({ time: new Date("2026-12-02T20:00:00-03:00") }); /* quarta, 20h: as duas lojas abertas */
  const tag = label + ": ";

  /* 1. Abrir o WhatsApp e voltar sem mandar não conclui nada. */
  await openSendScreen(page);
  check(tag + "tela de envio começa com 0 de 2 e as duas lojas na sacola", /0 de 2/.test(await page.locator(".send-progress-text").innerText()) && await bagSlugs(page) === BOTH);
  await openWhatsappMessage(page, GELADINHO);
  const whatsappLink = page.locator("a.whatsapp-send-button");
  check(tag + "botão se chama 'Abrir WhatsApp com a mensagem'", /Abrir WhatsApp com a mensagem/.test(await whatsappLink.innerText()));
  check(tag + "o link do WhatsApp leva só a mensagem da sorveteria", /Casquinha/.test(decodeURIComponent(await whatsappLink.getAttribute("href"))) && !/X-salada/.test(decodeURIComponent(await whatsappLink.getAttribute("href"))));
  const popupPromise = context.waitForEvent("page", { timeout: 4000 }).catch(() => null);
  await whatsappLink.click();
  const popup = await popupPromise;
  if (popup) { await popup.close().catch(() => {}); }
  await page.waitForTimeout(1200); /* tempo mais que suficiente para a versão antiga voltar sozinha para #/enviar */
  check(tag + "abrir o WhatsApp não marca a loja como enviada", await sentCount(page) === 0);
  check(tag + "abrir o WhatsApp não tira itens da sacola", await bagSlugs(page) === BOTH);
  check(tag + "abrir o WhatsApp continua na tela da mensagem", (await page.evaluate(() => location.hash)) === "#/pedido-gerado/" + GELADINHO);
  await page.goBack().catch(() => {});
  await page.evaluate(() => { location.hash = "#/enviar"; });
  await page.waitForSelector(".send-step");
  check(tag + "voltar sem mandar mantém '0 de 2' e as duas comandas pendentes", /0 de 2/.test(await page.locator(".send-progress-text").innerText()) && await page.locator(".send-step.is-sent").count() === 0);

  /* 2. Copiar mensagem não conclui nada. */
  await openWhatsappMessage(page, GELADINHO);
  await page.click("#copy-message-button");
  await page.waitForTimeout(500);
  const copied = await page.evaluate(() => navigator.clipboard.readText().catch(() => ""));
  check(tag + "'Copiar mensagem' copia a mensagem da sorveteria com endereço e pagamento", /Casquinha/.test(copied) && /Rua A, 10/.test(copied) && !/X-salada/.test(copied));
  check(tag + "copiar não marca enviado nem esvazia a sacola", await sentCount(page) === 0 && await bagSlugs(page) === BOTH);

  /* 3. Recarregar com comanda pendente: a sacola continua inteira e nada foi dado como enviado. */
  await page.reload();
  await page.waitForTimeout(600);
  check(tag + "recarregar com comanda pendente não perde nem baixa nada da sacola", await bagSlugs(page) === BOTH && await appOrderCount(page) === 0);

  /* 4. Confirmar o envio manual de UMA loja: só ela sai da sacola, e a baixa fica identificada como do cliente. */
  await openSendScreen(page);
  await openWhatsappMessage(page, GELADINHO);
  check(tag + "existe 'Já enviei pelo WhatsApp'", /Já enviei pelo WhatsApp/.test(await page.locator("#mark-sent-button").innerText()));
  await page.click("#mark-sent-button");
  await page.waitForFunction(() => location.hash === "#/enviar", null, { timeout: 3000 }).catch(() => {});
  await page.waitForSelector(".send-step");
  check(tag + "'Já enviei' dá baixa só na sorveteria", await sentCount(page) === 1 && await bagSlugs(page) === TREVO && /1 de 2/.test(await page.locator(".send-progress-text").innerText()));
  const partialHint = await page.locator(".send-hint").innerText();
  check(tag + "no progresso 1 de 2, a instrução explica a baixa sem prometer recebimento",
    /continuam na sacola/.test(partialHint) && /Já enviei pelo WhatsApp/.test(partialHint) &&
    /não confirma o recebimento pela loja/.test(partialHint) && !/lojas que já receberam/.test(partialHint));
  const sentText = await page.locator('.send-step[data-step-slug="' + GELADINHO + '"]').innerText();
  check(tag + "a comanda diz que foi o cliente que marcou e que isso não é 'Recebido pela loja'", /Você marcou como enviado no WhatsApp/.test(sentText) && /não significa que a loja recebeu/i.test(sentText) && !/Recebido pela loja/.test(sentText));
  check(tag + "'Já enviei' não cria pedido no app da loja", await appOrderCount(page) === 0);
  if (!contextOptions.isMobile) {
    await checkSentReceipt(page, tag, GELADINHO);
    check(tag + "medir a comanda não muda a marcação nem a sacola", await sentCount(page) === 1 && await bagSlugs(page) === TREVO);
  }
  await page.reload();
  await page.waitForTimeout(600);
  check(tag + "depois de recarregar, a sorveteria continua fora da sacola e o Trevo continua dentro", await bagSlugs(page) === TREVO);

  /* 5. Dois toques no pedido pelo app e jornada do dono. */
  await openSendScreen(page);
  await page.dblclick('[data-send-app="' + TREVO + '"]');
  await page.waitForFunction(() => /1 de 2/.test(document.querySelector(".send-progress-text").textContent), null, { timeout: 5000 }).catch(() => {});
  check(tag + "toque duplo em 'Pedir pelo app' gera um pedido só", await appOrderCount(page) === 1);
  check(tag + "pedido pelo app tira só o Trevo da sacola", await bagSlugs(page) === GELADINHO);
  await page.goto(indexUrl + "#/meus-pedidos");
  await page.waitForSelector(".my-order");
  check(tag + "cliente ainda não vê 'Recebido pela loja' antes da ação do dono", !/Recebido pela loja/.test(await page.locator(".my-order").first().innerText()));
  await page.goto(indexUrl + "#/dono/" + TREVO);
  await page.waitForSelector("#owner-inbox");
  check(tag + "dono vê o pedido como novo (enviado), ainda não recebido", await page.locator('#owner-inbox .inbox-order[data-status="sent"]').count() === 1);
  const readTape = () => page.evaluate(() => {
    const totalText = document.querySelector(".cash-tape .tape-total .visually-hidden").textContent;
    return { totalCents: Math.round(Number(totalText.replace(/[^\d,]/g, "").replace(",", ".")) * 100), orders: Number(document.querySelectorAll(".cash-tape .tape-subtotal")[1].textContent.match(/^(\d+)/)[1]), testRows: document.querySelectorAll(".cash-tape .test-tag").length };
  });
  const before = await readTape();
  await page.locator('#owner-inbox [data-inbox-action="receive"]').click();
  await page.goto(indexUrl + "#/meus-pedidos");
  await page.waitForSelector(".my-order");
  check(tag + "cliente só vê 'Recebido pela loja' depois que o dono toca em 'Recebi'", /Recebido pela loja/.test(await page.locator(".my-order").first().innerText()));
  await page.goto(indexUrl + "#/dono/" + TREVO);
  await page.waitForSelector("#owner-inbox");
  const received = await readTape();
  check(tag + "receber o pedido ainda não mexe no caixa", received.totalCents === before.totalCents && received.testRows === before.testRows);
  const deliveredCents = await page.evaluate(() => loadAppOrders()[0].totalCents);
  for (const actionName of ["prepare", "dispatch", "finish"]) { await page.locator('#owner-inbox [data-inbox-action="' + actionName + '"]').click(); }
  const after = await readTape();
  check(tag + "caixa sobe uma vez só, pelo total do pedido, depois da entrega", deliveredCents > 0 && after.totalCents === before.totalCents + deliveredCents && after.orders === before.orders + 1);
  await page.reload();
  await page.waitForSelector(".cash-tape");
  const reloaded = await readTape();
  check(tag + "depois de recarregar o caixa não duplica o pedido", reloaded.totalCents === after.totalCents && reloaded.orders === after.orders);

  /* 6. Item que esgota já na tela de envio: só a loja afetada trava, a outra segue, a sacola fica. */
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); return resetSendGate(true); });
  /* agora o caso difícil: o item esgota DEPOIS da revisão, com a tela de envio aberta */
  await openSendScreen(page);
  /* o dono marca "esgotado" (a mesma função do Painel do comerciante) enquanto o cliente está na tela de envio */
  await page.evaluate(() => { replaceDemoFoodBusiness(setProductSoldOutInBusiness(findDemoBusinessBySlug("lanchonete-do-trevo-demo"), "x-salada", true).business); });
  await page.click('[data-send-app="' + TREVO + '"]', { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(1500);
  check(tag + "item esgotado depois da revisão: o Trevo não é enviado", await appOrderCount(page) === 0 && await sentCount(page) === 0);
  check(tag + "item esgotado: continua na tela de envio, sem ir embora da sacola", (await page.evaluate(() => location.hash)) === "#/enviar" && await bagSlugs(page) === BOTH);
  check(tag + "item esgotado: o aviso aparece na comanda do Trevo", (await page.locator('.send-step[data-step-slug="' + TREVO + '"]').count()) === 1 && /esgotad/i.test(await page.locator('.send-step[data-step-slug="' + TREVO + '"]').innerText()));
  check(tag + "item esgotado: o botão do Trevo fica travado", await page.locator('[data-send-app="' + TREVO + '"]').count() === 0 || await page.locator('[data-send-app="' + TREVO + '"]').isDisabled());
  await page.click('[data-send-app="' + GELADINHO + '"]', { timeout: 3000 }).catch(() => {}); /* na versão antiga o botão nem existe mais aqui */
  await page.waitForFunction(() => /1 de 2/.test(document.querySelector(".send-progress-text").textContent), null, { timeout: 5000 }).catch(() => {});
  check(tag + "item esgotado: a sorveteria segue e envia normalmente", await appOrderCount(page) === 1 && await page.evaluate(() => loadAppOrders()[0].businessSlug) === GELADINHO);
  check(tag + "item esgotado: a sacola guarda só o Trevo", await bagSlugs(page) === TREVO);

  /* 7. Mensagem já aberta e a loja muda (item esgota): o link não abre, a sacola fica, mas dá para registrar o que o cliente já mandou. */
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); return resetSendGate(true); });
  await openSendScreen(page);
  await openWhatsappMessage(page, TREVO);
  const requestsBefore = blockedRequests.length;
  await page.evaluate(() => { replaceDemoFoodBusiness(setProductSoldOutInBusiness(findDemoBusinessBySlug("lanchonete-do-trevo-demo"), "x-salada", true).business); });
  const stalePopupPromise = context.waitForEvent("page", { timeout: 2500 }).catch(() => null);
  await page.locator("a.whatsapp-send-button").click({ timeout: 3000 }).catch(() => {});
  const stalePopup = await stalePopupPromise;
  if (stalePopup) { await stalePopup.close().catch(() => {}); }
  await page.waitForTimeout(600);
  check(tag + "mensagem aberta e item esgotou: o link não abre o WhatsApp", !stalePopup && blockedRequests.length === requestsBefore);
  check(tag + "mensagem aberta e item esgotou: mostra o motivo e não marca nem tira nada", /Não dá para abrir o WhatsApp agora/.test(await page.locator("#screen-root").innerText()) && /esgotado/.test(await page.locator("#screen-root").innerText()) &&
    await sentCount(page) === 0 && await bagSlugs(page) === BOTH && await page.locator("a.whatsapp-send-button").count() === 0);
  await page.click("#mark-sent-button", { timeout: 3000 }).catch(() => {});
  await page.waitForFunction(() => location.hash === "#/enviar", null, { timeout: 3000 }).catch(() => {});
  check(tag + "mesmo com a loja travada, dá para registrar a mensagem que o cliente já mandou (só aquela loja)", await sentCount(page) === 1 && await bagSlugs(page) === GELADINHO);

  /* 8. Resumo final: o que o cliente marcou não vira "a loja recebeu". */
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); return resetSendGate(true); });
  await openSendScreen(page);
  for (const storeSlug of [TREVO, GELADINHO]) {
    await openWhatsappMessage(page, storeSlug);
    await page.click("#mark-sent-button", { timeout: 3000 }).catch(() => {});
    await page.waitForFunction(() => location.hash === "#/enviar", null, { timeout: 3000 }).catch(() => {});
    await page.waitForSelector(".send-step", { timeout: 3000 }).catch(() => {});
  }
  const whatsappSummary = await page.locator(".send-done").first().innerText({ timeout: 2000 }).catch(() => "");
  check(tag + "resumo com as 2 comandas marcadas no WhatsApp (0 pedidos pelo app) não diz que a loja recebeu pelo app", await appOrderCount(page) === 0 && !/Pelo app/i.test(whatsappSummary) && /No WhatsApp: você marcou 2 pedidos como enviados/.test(whatsappSummary) && /não sabe se a loja recebeu/.test(whatsappSummary));
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); return resetSendGate(true); });
  await openSendScreen(page);
  await page.click('[data-send-app="' + TREVO + '"]', { timeout: 3000 }).catch(() => {});
  await page.waitForFunction(() => /1 de 2/.test(document.querySelector(".send-progress-text").textContent), null, { timeout: 5000 }).catch(() => {});
  await openWhatsappMessage(page, GELADINHO);
  await page.click("#mark-sent-button", { timeout: 3000 }).catch(() => {});
  await page.waitForFunction(() => location.hash === "#/enviar", null, { timeout: 3000 }).catch(() => {});
  await page.waitForSelector(".send-done", { timeout: 3000 }).catch(() => {});
  const mixedSummary = await page.locator(".send-done").first().innerText({ timeout: 2000 }).catch(() => "");
  check(tag + "resumo misto separa o app (1 pedido na caixa da loja) do WhatsApp (1 marcado pelo cliente)", /Pelo app: 1 pedido chegou na caixa da loja/.test(mixedSummary) && /No WhatsApp: você marcou 1 pedido como enviado/.test(mixedSummary));

  /* 9. Reenvio ("Ver a mensagem ou mandar de novo") com a loja fechada ou o item esgotado: ver e copiar, mas não abrir o WhatsApp; a marcação fica. */
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); return resetSendGate(true); });
  await openSendScreen(page);
  await openWhatsappMessage(page, GELADINHO);
  await page.click("#mark-sent-button", { timeout: 3000 }).catch(() => {});
  await page.waitForFunction(() => location.hash === "#/enviar", null, { timeout: 3000 }).catch(() => {});
  await page.waitForSelector(".send-step", { timeout: 3000 }).catch(() => {});
  await page.evaluate(() => { replaceDemoFoodBusiness(setProductSoldOutInBusiness(findDemoBusinessBySlug("sorveteria-geladinho-demo"), "casquinha-mista", true).business); renderOrderSendScreen(document.getElementById("screen-root")); });
  await page.click('.send-step[data-step-slug="' + GELADINHO + '"] a[href="#/pedido-gerado/' + GELADINHO + '"]', { timeout: 3000 }).catch(() => {});
  await page.waitForSelector(".whatsapp-bubble", { timeout: 3000 }).catch(() => {});
  const resendText = await page.locator("#screen-root").innerText();
  check(tag + "reenvio com item esgotado: mostra a mensagem e o motivo, sem botão que abre o WhatsApp", (await page.locator(".whatsapp-bubble").count()) === 1 && /Não dá para abrir o WhatsApp agora/.test(resendText) && await page.locator("a.whatsapp-send-button").count() === 0);
  await page.click("#copy-message-button", { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(400);
  check(tag + "reenvio bloqueado ainda deixa copiar a mensagem", /Casquinha/.test(await page.evaluate(() => navigator.clipboard.readText().catch(() => ""))));
  check(tag + "reenvio bloqueado não desfaz a marcação anterior", await sentCount(page) === 1 && await bagSlugs(page) === TREVO);
  await page.evaluate(() => { replaceDemoFoodBusiness(setProductSoldOutInBusiness(findDemoBusinessBySlug("sorveteria-geladinho-demo"), "casquinha-mista", false).business); });
  await page.evaluate(() => { renderOrderMessageScreen(document.getElementById("screen-root"), "sorveteria-geladinho-demo"); });
  check(tag + "reenvio liberado de novo quando o item volta (o bloqueio não é permanente)", await page.locator("a.whatsapp-send-button").count() === 1 || await page.locator("#demo-number-form").count() === 1);

  /* 10. Reenvio com a LOJA FECHADA (o relógio vai para as 4h da manhã): mesmo bloqueio, marcação preservada, e reabre quando abre. */
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); return resetSendGate(true); });
  await openSendScreen(page);
  await openWhatsappMessage(page, GELADINHO);
  await page.click("#mark-sent-button", { timeout: 3000 }).catch(() => {});
  await page.waitForFunction(() => location.hash === "#/enviar", null, { timeout: 3000 }).catch(() => {});
  await page.waitForSelector(".send-step", { timeout: 3000 }).catch(() => {});
  await page.clock.setSystemTime(new Date("2026-12-03T04:00:00-03:00"));
  await page.evaluate(() => { renderOrderSendScreen(document.getElementById("screen-root")); });
  await page.click('.send-step[data-step-slug="' + GELADINHO + '"] a[href="#/pedido-gerado/' + GELADINHO + '"]', { timeout: 3000 }).catch(() => {});
  await page.waitForSelector(".whatsapp-bubble", { timeout: 3000 }).catch(() => {});
  const closedText = await page.locator("#screen-root").innerText();
  check(tag + "reenvio com a loja fechada: mostra a mensagem, bloqueia o WhatsApp e não manda 'confirmar abaixo' numa comanda já marcada",
    (await page.locator(".whatsapp-bubble").count()) === 1 && /Não dá para abrir o WhatsApp agora/.test(closedText) && await page.locator("a.whatsapp-send-button").count() === 0 &&
    !/confirmar abaixo/.test(closedText) && /já marcou esta comanda como enviada/.test(closedText));
  check(tag + "reenvio com a loja fechada: a marcação e a sacola ficam", await sentCount(page) === 1 && await bagSlugs(page) === TREVO);
  await page.clock.setSystemTime(new Date("2026-12-02T20:00:00-03:00"));
  await page.evaluate(() => { renderOrderMessageScreen(document.getElementById("screen-root"), "sorveteria-geladinho-demo"); });
  check(tag + "quando a loja reabre, o reenvio volta a funcionar", await page.locator("a.whatsapp-send-button").count() === 1 || await page.locator("#demo-number-form").count() === 1);

  /* 11. Loja que some depois da tela desenhada: o toque não abre o WhatsApp. */
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); return resetSendGate(true); });
  await openSendScreen(page);
  await openWhatsappMessage(page, GELADINHO);
  const sentToWhatsapp = blockedRequests.length;
  await page.evaluate(() => { const find = window.findDemoBusinessBySlug; window.findDemoBusinessBySlug = (slug) => slug === "sorveteria-geladinho-demo" ? null : find(slug); });
  await page.click("a.whatsapp-send-button");
  await page.waitForTimeout(600);
  check(tag + "loja que sumiu: o link sai, a sacola fica e nada vai ao WhatsApp", await page.locator("a.whatsapp-send-button").count() === 0 && await bagSlugs(page) === BOTH && blockedRequests.length === sentToWhatsapp);

  /* 12. Pedido já feito pelo app: a rota direta leva ao acompanhamento, e voltar não reabre o WhatsApp. */
  await page.reload();
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); return resetSendGate(true); });
  await openSendScreen(page);
  await page.click('[data-send-app="' + GELADINHO + '"]');
  await page.waitForFunction(() => ORDER_SEND_BATCH.steps.some((step) => step.sentChannel === "app"), null, { timeout: 8000 });
  await page.evaluate((slug) => { location.hash = "#/pedido-gerado/" + slug; }, GELADINHO);
  await page.waitForFunction(() => location.hash.indexOf("#/pedido/") === 0, null, { timeout: 3000 }).catch(() => {});
  check(tag + "rota direta de pedido do app vai ao acompanhamento, sem WhatsApp nem 'você marcou'", (await page.evaluate(() => location.hash)).indexOf("#/pedido/") === 0 && await page.locator("a.whatsapp-send-button").count() === 0 && !/Você marcou como enviado/.test(await page.locator("#screen-root").innerText()) && await bagSlugs(page) === TREVO);
  await page.goBack().catch(() => {});
  await page.waitForTimeout(400);
  check(tag + "voltar depois do desvio não cai de novo na mensagem", (await page.evaluate(() => location.hash)) === "#/enviar");

  check(tag + "nenhuma requisição saiu para o WhatsApp de verdade (só as bloqueadas)", blockedRequests.every((requestUrl) => /wa\.me|whatsapp\.com/.test(requestUrl)));
  check(tag + "nenhum erro de página", pageErrors.length === 0);
  if (pageErrors.length) { console.log(pageErrors.join("\n")); }
  await browser.close();
}

(async () => {
  await runScenarios("celular", devices["iPhone 13"]);
  await runScenarios("computador", { viewport: { width: 1280, height: 800 } });

  const failed = results.filter((result) => !result.ok);
  console.log("\n" + (results.length - failed.length) + " de " + results.length + " verificações passaram.");
  process.exit(failed.length ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(1); });
