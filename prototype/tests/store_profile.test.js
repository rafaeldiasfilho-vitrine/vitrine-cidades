"use strict";
/* Conteúdo extra da loja da RD (Rafael, 14/12: "tudo"): folha de cada serviço, "O que eu preciso?", aviso de vencimento,
   quem assina, dúvidas, guias e mapa. Os textos vêm do site da empresa; nada promete preço nem prazo. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const P = require("../src/store_profile_logic.js");
const { DEMO_SERVICE_BUSINESSES } = require("../data/demo_service_businesses_data.js");
require("../data/rd_engenharia_profile_data.js");
const { listServicesOfBusiness } = require("../src/service_request_logic.js");

const RD = DEMO_SERVICE_BUSINESSES.find((business) => business.businessSlug === "rd-engenharia");
const GARAGE = DEMO_SERVICE_BUSINESSES.find((business) => business.businessSlug === "mecanica-do-toninho-demo");

test("todo serviço da RD tem folha com o que é, para quem, o que levar e os 4 passos; lojas sem perfil não têm", () => {
  listServicesOfBusiness(RD).forEach((service) => {
    const sheet = P.buildServiceSheet(RD, service.serviceSlug);
    assert.equal(sheet.code, "SUCCESS_SHEET_BUILT", service.serviceSlug);
    assert.ok(sheet.whatText && sheet.whoText && sheet.deliverableText);
    assert.ok(sheet.documents.length >= 3);
    assert.equal(sheet.steps.length, 4);
  });
  assert.equal(P.buildServiceSheet(GARAGE, "troca-de-oleo").code, "ERROR_NO_PROFILE");
  assert.equal(P.buildServiceSheet(RD, "nao-existe").code, "ERROR_SERVICE_NOT_IN_PROFILE");
});

test("nenhum texto do perfil cita valor em reais nem prazo em dias", () => {
  const text = JSON.stringify(RD.profile);
  assert.doesNotMatch(text, /R\$\s?\d/);
  assert.doesNotMatch(text, /\b\d+\s*(dias|semanas)\b/i);
});

test("O que eu preciso?: sugere cada serviço uma vez, na ordem; sem nada marcado ou perfil errado dá erro", () => {
  assert.equal(P.listWizardProfiles(RD).length, 3);
  const result = P.computeWizardResult(RD, "business", [1, 2]);
  assert.equal(result.code, "SUCCESS_WIZARD_RESULT");
  const slugs = result.suggestions.map((suggestion) => suggestion.serviceSlug);
  assert.ok(slugs.every((slug) => listServicesOfBusiness(RD).some((service) => service.serviceSlug === slug)), "só serviços que a loja lista");
  assert.equal(new Set(result.suggestions.map((suggestion) => suggestion.resultKey)).size, result.suggestions.length);
  assert.equal(P.computeWizardResult(RD, "business", []).code, "ERROR_NOTHING_PICKED");
  assert.equal(P.computeWizardResult(RD, "business", [99, -1, 1.5, "0"]).code, "ERROR_NOTHING_PICKED");
  assert.equal(P.computeWizardResult(RD, "nao-existe", [0]).code, "ERROR_UNKNOWN_WIZARD_PROFILE");
  assert.equal(P.computeWizardResult(GARAGE, "business", [0]).code, "ERROR_UNKNOWN_WIZARD_PROFILE");
});

test("aviso de vencimento: monta a mensagem; sem nome, data torta ou documento desconhecido dão erro", () => {
  const ok = P.buildExpiryReminderMessage(RD, { documentKey: "avcb", customerName: "  Ana   Souza ", expiryMonthText: "08/2027" });
  assert.equal(ok.code, "SUCCESS_REMINDER_MESSAGE_BUILT");
  assert.match(ok.messageText, /Nome: Ana Souza/);
  assert.match(ok.messageText, /Vence em: 08\/2027/);
  assert.equal(P.buildExpiryReminderMessage(RD, { documentKey: "avcb", customerName: "Ana" }).messageText.includes("não sei a data"), true);
  assert.equal(P.buildExpiryReminderMessage(RD, { documentKey: "avcb", customerName: " " }).code, "ERROR_REQUEST_NAME_MISSING");
  ["13/2027", "00/2027", "8/2027", "08/27", "2027-08", "ontem"].forEach((expiryMonthText) => {
    assert.equal(P.buildExpiryReminderMessage(RD, { documentKey: "avcb", customerName: "Ana", expiryMonthText }).code, "ERROR_EXPIRY_MONTH_INVALID", expiryMonthText);
  });
  assert.equal(P.buildExpiryReminderMessage(RD, { documentKey: "xyz", customerName: "Ana" }).code, "ERROR_UNKNOWN_REMINDER_DOCUMENT");
  assert.equal(P.buildExpiryReminderMessage(GARAGE, { documentKey: "avcb", customerName: "Ana" }).code, "ERROR_UNKNOWN_REMINDER_DOCUMENT");
});

test("quem assina: nome, CREA, formações e CNPJ; sem foto enquanto o dono não mandar; foto fora de assets/brand é ignorada", () => {
  const card = P.buildProfileLeadCard(RD);
  assert.equal(card.code, "SUCCESS_LEAD_BUILT");
  assert.equal(card.creaText, "CREA-SP 5071022821");
  assert.ok(card.education.length >= 4);
  assert.equal(card.photoSrc, "");
  assert.match(card.companyLines[0], /^CNPJ 27\.839\.324\/0001-74/);
  const withPhoto = (photo) => P.buildProfileLeadCard({ profile: { lead: { name: "X", photo } } }).photoSrc;
  assert.equal(withPhoto("assets/brand/rafael.webp"), "assets/brand/rafael.webp");
  assert.equal(withPhoto("https://x.com/a.webp"), "");
  assert.equal(P.buildProfileLeadCard(GARAGE).code, "ERROR_NO_LEAD");
});

test("dúvidas e guias: só links de guias que o perfil lista, no site da empresa; mapa só do Google", () => {
  const faq = P.listProfileFaq(RD);
  assert.equal(faq.length, 11);
  assert.ok(faq.some((item) => item.guideUrl.startsWith("https://rdibiraengenharia.com.br/guias/")));
  assert.ok(faq.some((item) => item.guideUrl === ""), "pergunta sem guia fica sem link");
  assert.equal(P.listProfileGuides(RD).length, 8);
  const tricky = { profile: { siteBaseUrl: "https://rdibiraengenharia.com.br", guides: [{ slug: "guias/ok", title: "t", intro: "i" }], faq: [
    { q: "a", a: "b", guideSlug: "guias/ok" }, { q: "c", a: "d", guideSlug: "guias/outro" }, { q: "e", a: "f", guideSlug: "https://evil.example/x" }, { q: "g", a: "h", guideSlug: "../x" }] } };
  assert.deepEqual(P.listProfileFaq(tricky).map((item) => item.guideUrl), ["https://rdibiraengenharia.com.br/guias/ok", "", "", ""]);
  assert.deepEqual(P.buildProfileMapLinks(RD).links.map((link) => link.label), ["Como chegar", "Ver no Google Maps"]);
  assert.equal(P.buildProfileMapLinks({ profile: { mapLinks: { directionsUrl: "https://evil.example/", placeUrl: "http://www.google.com/maps/x" } } }).code, "ERROR_NO_MAP_LINKS");
  assert.deepEqual(P.listProfileFaq(GARAGE), []);
});

test("a tela da RD liga tudo: folha por serviço, assistente, aviso, estrelas e arquivos no index.html", () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
  const service = read("src/screen_service_page.js");
  ["buildStoreProfileTopHtml(business)", "buildStoreProfileBottomHtml(business)", "wireStoreProfile(screenRootElement, business)", "data-service-detail"].forEach((piece) => assert.ok(service.includes(piece), piece));
  const html = read("index.html");
  ["data/rd_engenharia_profile_data.js", "src/store_profile_logic.js", "src/screen_store_profile.js", "styles/styles_store_profile.css"].forEach((file) => assert.ok(html.includes(file), file));
  assert.match(read("src/screen_store_trust.js"), /buildReviewStarsHtml\(review\.stars\)/);
});

test("documento de exemplo: só aparece se disser que é exemplo, com imagem em assets/samples e legenda; o arquivo da RD é inventado e marcado", () => {
  const samples = P.listProfileSampleDocuments(RD);
  assert.equal(samples.length, 11);
  assert.equal(samples[0].serviceSlug, "pgr");
  assert.match(samples[0].caption, /Exemplo ilustrativo/);
  const valid = { title: "T", caption: "C", src: "assets/samples/a.svg", isExample: true };
  const wrap = (sample) => P.listProfileSampleDocuments({ profile: { sampleDocuments: [sample] } }).length;
  assert.equal(wrap(valid), 1);
  assert.equal(wrap({ ...valid, isExample: false }), 0, "sem marcar como exemplo não aparece");
  assert.equal(wrap({ ...valid, isExample: undefined }), 0);
  assert.equal(wrap({ ...valid, src: "https://x.com/a.svg" }), 0);
  assert.equal(wrap({ ...valid, src: "assets/products/a.svg" }), 0);
  assert.equal(wrap({ ...valid, caption: " " }), 0);
  assert.equal(wrap({ ...valid, title: "" }), 0);
  assert.deepEqual(P.listProfileSampleDocuments(GARAGE), []);
  assert.match(samples[0].coverSrc, /^assets\/samples\/.*capa.*\.svg$/);
  assert.equal(P.listProfileSampleDocuments({ profile: { sampleDocuments: [{ ...valid, coverSrc: "https://x.com/c.svg" }] } })[0].coverSrc, "", "capa fora de assets/samples é ignorada");
  [samples[0].src, samples[0].coverSrc].forEach((file) => {
    const svg = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    assert.match(svg, /EXEMPLO/, file);
    assert.match(svg, /inventad/, file);
    assert.match(svg, /sem valor legal/i, file);
    ["5071022821", "27.839.324", "Rafael", "Rua José Alves"].forEach((realData) => assert.ok(!svg.includes(realData), "dado real no exemplo " + file + ": " + realData));
  });
});

test("documentos de exemplo: cada serviço da RD tem o seu, com capa e folha marcadas como inventadas e sem dado real", () => {
  const serviceSlugs = RD.serviceSections.flatMap((section) => section.services).map((service) => service.serviceSlug).sort();
  const sampleSlugs = P.listProfileSampleDocuments(RD).map((sample) => sample.serviceSlug).sort();
  assert.deepEqual(sampleSlugs, serviceSlugs, "um exemplo por serviço, sem repetir");
  P.listProfileSampleDocuments(RD).forEach((sample) => {
    assert.match(sample.caption, /inventad/);
    assert.match(sample.title, /^Exemplo de /);
    assert.ok(sample.coverSrc, "capa de " + sample.serviceSlug);
    [sample.src, sample.coverSrc].forEach((file) => {
      const svg = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
      assert.match(svg, /<title/, file);
      assert.match(svg, /EXEMPLO/, file);
      assert.match(svg, /RD Engenharia – exemplo/, "marca d'água em " + file);
      assert.match(svg, /sem valor legal/i, file);
      assert.match(svg, /inventad/, file);
      assert.ok(!/https?:\/\//.test(svg.replace("http://www.w3.org/2000/svg", "")), "sem link externo em " + file);
      assert.ok(!/<script|<image|href=/i.test(svg), "sem script nem imagem externa em " + file);
      ["5071022821", "27.839.324", "Rafael", "Rua José Alves", "CREA", "ART "].forEach((realData) => assert.ok(!svg.includes(realData), "dado real em " + file + ": " + realData));
    });
  });
});

test("gerador dos exemplos: a folha cabe na página e a lista da loja mostra todos os exemplos", () => {
  const generator = require("../tools/generate_rd_sample_documents.js");
  generator.SAMPLE_DOCUMENTS.forEach((document) => assert.doesNotThrow(() => generator.buildPageSvg(document), document.slug));
  assert.equal(generator.buildSampleDocumentEntries().length, 10);
});

/* Bug do revisor de telas (PR 55): a Mecânica do Toninho, que não tem perfil, quebrava com
   "Cannot read properties of null (reading 'reminderDocuments')" porque o bloco do aviso de vencimento era montado para toda loja de orçamento. */
test("regressão: loja de orçamento sem perfil (oficina) monta a página sem erro e sem os blocos da RD", () => {
  const vm = require("node:vm");
  const sandbox = { escapeHtmlText: (text) => String(text), console };
  vm.createContext(sandbox);
  ["src/service_request_logic.js", "src/store_profile_logic.js", "src/screen_service_page.js", "src/screen_store_profile.js"].forEach((file) => vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), sandbox, { filename: file }));
  assert.doesNotThrow(() => sandbox.buildStoreProfileBottomHtml(GARAGE));
  assert.equal(sandbox.buildStoreProfileBottomHtml(GARAGE), "");
  assert.equal(sandbox.buildStoreProfileTopHtml(GARAGE), "");
  assert.equal(sandbox.buildServiceSampleThumbHtml(GARAGE, { serviceSlug: "pgr" }), "");
  assert.equal(sandbox.buildStoreProfileBottomHtml(null), "");
  assert.match(sandbox.buildStoreProfileBottomHtml(RD), /Aviso de vencimento/);
  assert.match(sandbox.buildStoreProfileBottomHtml(RD), /Contato real/);
  assert.doesNotMatch(sandbox.buildStoreProfileBottomHtml(GARAGE), /Contato real/);
  assert.match(sandbox.buildStoreProfileTopHtml(RD), /Como funciona/);
  assert.match(sandbox.buildServiceSampleThumbHtml(RD, { serviceSlug: "pgr" }), /data-sample-index="0"/);
  assert.equal(sandbox.buildServiceSampleThumbHtml(RD, { serviceSlug: "nao-existe" }), "");
  assert.equal(sandbox.buildStoreSampleDocumentsHtml, undefined, "não existe mais o bloco de exemplos agrupados no topo");
});

/* Pedido do Rafael (16/12): os exemplos ficam junto de cada documento, antes do nome, e não todos juntos no começo da página. */
test("regressão: o exemplo de cada documento vem antes do nome do serviço, na própria linha, e não agrupado no topo", () => {
  const vm = require("node:vm");
  const sandbox = { escapeHtmlText: (text) => String(text), console, document: {} };
  vm.createContext(sandbox);
  ["src/store_profile_logic.js", "src/screen_store_profile.js"].forEach((file) => vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), sandbox, { filename: file }));
  const pageSource = fs.readFileSync(path.join(__dirname, "..", "src/screen_service_page.js"), "utf8");
  assert.doesNotMatch(pageSource, /buildStoreSampleDocumentsHtml/, "a página não monta mais a fileira de exemplos no topo");
  const slugs = P.listProfileSampleDocuments(RD).map((sample) => sample.serviceSlug);
  const rowHtml = (slug) => sandbox.buildServiceSampleThumbHtml(RD, { serviceSlug: slug });
  slugs.forEach((slug) => assert.equal((rowHtml(slug).match(/data-sample-index/g) || []).length, 1, "um exemplo para " + slug));
  assert.match(pageSource, /sampleThumbHtml \+ '<div class="service-row-text">/, "a miniatura vem antes do bloco com o nome");
});

/* Revisão do Gustavo no PR 68 (16/12). */
test("regressão: avaliações e redes não usam fundo branco fixo com texto claro (ilegível no modo escuro)", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "styles/styles_trust_daily.css"), "utf8");
  ["google-review", "social-link"].forEach((name) => {
    const rule = css.split("\n").find((line) => line.startsWith("." + name + " {"));
    assert.ok(rule, name);
    assert.doesNotMatch(rule, /background:\s*#FFF/i, name + " segue o tema");
    assert.match(rule, /background:\s*var\(--card\)/);
    assert.match(rule, /color:\s*var\(--ink\)/);
  });
});

test("regressão: a janela de 'Trabalhos feitos' deixa passar para as outras fotos (botões, setas e deslize)", () => {
  const page = fs.readFileSync(path.join(__dirname, "..", "src/screen_service_page.js"), "utf8");
  assert.match(page, /function openWorkPhotoSheet\(photos, startIndex, opener\)/);
  assert.match(page, /work-photo-prev/);
  assert.match(page, /work-photo-next/);
  assert.match(page, /ArrowRight/);
  assert.match(page, /touchend/);
});

test("exemplo aberto traz nome, descrição e os botões 'Pedir orçamento' e 'Saiba mais' do serviço", () => {
  const screen = fs.readFileSync(path.join(__dirname, "..", "src/screen_store_profile.js"), "utf8");
  assert.match(screen, /sample-sheet-description/);
  assert.match(screen, /id="sample-sheet-request"/);
  assert.match(screen, /id="sample-sheet-more">Saiba mais/);
  assert.match(screen, /openSampleDocumentSheet\(samples\[Number\(sampleButton\.getAttribute\("data-sample-index"\)\)\], sampleButton, business\)/);
});

test("regressão: as dobras (Não sabe o que precisa?, Dúvidas...) seguem o tema em vez de fundo branco fixo", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "styles/styles_store_profile.css"), "utf8");
  const rule = css.split("\n").find((line) => line.startsWith(".profile-fold {"));
  assert.match(rule, /background:\s*var\(--card\)/);
});

/* Captura do Rafael (16/12): no celular, em modo escuro, miniatura + texto + botão lado a lado deixavam o título cortado. */
test("regressão: a linha do serviço com exemplo empilha sempre (capa, nome, descrição, botões), sem depender da largura da tela", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "styles/styles_store_profile.css"), "utf8");
  const rule = css.split("\n").find((line) => line.startsWith(".service-row-has-sample {"));
  assert.match(rule, /flex-direction:\s*column/);
  assert.match(css, /\.service-row-has-sample \.service-request-button \{ width: 100%; \}/);
  assert.doesNotMatch(css, /@media \(max-width: 600px\)[^}]*service-row-has-sample/);
});
