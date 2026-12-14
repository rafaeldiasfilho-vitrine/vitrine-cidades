"use strict";
/* RD Engenharia: primeira empresa de verdade no protótipo (teste pedido pelo Rafael em 14/12/2026). Pede orçamento,
   nunca mostra preço nem prazo (regra do site da empresa), usa as palavras de escritório (não de oficina) e só mostra
   fotos de projetos anonimizados que o dono autorizou. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../src/service_request_logic.js");
const { DEMO_SERVICE_BUSINESSES } = require("../data/demo_service_businesses_data.js");
const { DEMO_CATEGORIES } = require("../data/demo_city_data.js");

const RD = DEMO_SERVICE_BUSINESSES.find((business) => business.businessSlug === "rd-engenharia");
const GARAGE = DEMO_SERVICE_BUSINESSES.find((business) => business.businessSlug === "mecanica-do-toninho-demo");

test("RD Engenharia entra como serviço com pedido de orçamento, na categoria Engenharia e projetos", () => {
  assert.ok(RD, "a loja existe");
  assert.equal(L.readServiceRequestKind(RD), "quote");
  const category = DEMO_CATEGORIES.find((row) => row.categorySlug === RD.categorySlug);
  assert.equal(category.categoryKind, "services");
  assert.equal(category.categoryName, "Engenharia e projetos");
});

test("nenhum serviço da RD tem preço: todos saem como sob orçamento", () => {
  const services = L.listServicesOfBusiness(RD);
  assert.ok(services.length >= 10);
  services.forEach((service) => {
    assert.equal(service.startingPriceCents, null, service.serviceName);
    assert.equal(L.describeServicePrice(service).priceText, "sob orçamento");
  });
});

test("a mensagem de orçamento da RD usa palavras de escritório e não promete valor nem prazo", () => {
  const service = L.findServiceBySlug(RD, "regularizacao-habite-se");
  const result = L.buildQuoteRequestMessage(RD, service, { customerName: "Ana", problemText: "varanda sem projeto", preferredWhenText: "terça" }, "Ibirá");
  assert.equal(result.code, "SUCCESS_MESSAGE_BUILT");
  assert.match(result.messageText, /O que você precisa: varanda sem projeto/);
  assert.match(result.messageText, /Melhor dia para a visita: terça/);
  assert.doesNotMatch(result.messageText, /levar|R\$/);
  assert.match(result.messageText, /valor e o prazo só saem depois/);
});

test("falhas do pedido de orçamento da RD: sem nome, sem o que precisa, serviço inexistente", () => {
  const service = L.findServiceBySlug(RD, "avcb-clcb");
  assert.equal(L.buildQuoteRequestMessage(RD, service, { problemText: "AVCB" }, "Ibirá").code, "ERROR_REQUEST_NAME_MISSING");
  assert.equal(L.buildQuoteRequestMessage(RD, service, { customerName: "Ana", problemText: " " }, "Ibirá").code, "ERROR_REQUEST_PROBLEM_MISSING");
  assert.equal(L.findServiceBySlug(RD, "servico-que-nao-existe"), null);
});

test("palavras do formulário: a oficina continua com as dela; texto vazio ou longo demais volta ao padrão", () => {
  assert.equal(L.readQuoteWording(GARAGE).specialtiesHeading, "O que a oficina faz");
  assert.equal(L.readQuoteWording(GARAGE).whenMessageLabel, "Quando posso levar");
  assert.equal(L.readQuoteWording(RD).specialtiesHeading, "O que a RD Engenharia faz");
  assert.equal(L.readQuoteWording({ quoteWording: { problemLabel: "   " } }).problemLabel, "O que está acontecendo");
  assert.equal(L.readQuoteWording(null).whenLabel, "Quando pode levar");
});

test("bug 'a resposta vem quando a oficina abrir' em loja que não é oficina: o aviso de fechado é neutro", () => {
  assert.doesNotMatch(L.describeServiceRequestKind(RD).closedTail, /oficina/);
});

test("fotos da RD: só projetos anonimizados autorizados, com arquivo local que existe", () => {
  const photos = L.listAuthorizedWorkPhotos(RD);
  assert.equal(photos.length, 4);
  photos.forEach((photo) => {
    assert.equal(photo.isDemoDrawing, false);
    assert.ok(fs.existsSync(path.join(__dirname, "..", photo.src)), photo.src);
  });
});

test("legenda das fotos: projetos reais dizem que têm autorização; desenhos da oficina continuam marcados como demonstração", () => {
  assert.match(L.describeWorkPhotosCredit(RD, L.listAuthorizedWorkPhotos(RD)), /^Trabalhos de RD Engenharia, .*autorização do dono\.$/);
  assert.match(L.describeWorkPhotosCredit(GARAGE, L.listAuthorizedWorkPhotos(GARAGE)), /^Demonstração: desenhos/);
  assert.match(L.describeWorkPhotosCredit(RD, []), /^Demonstração/);
  assert.match(L.describeWorkPhotosCredit(null, [{ isDemoDrawing: false }, {}]), /^Demonstração/, "uma foto sem marca basta para manter o aviso");
});

/* Logo e fundo da marca (Rafael, 14/12: "tem que colocar a logo da empresa, fundo, tudo"). */
const { resolveStoreBrand, STORE_BRAND_THEMES } = require("../src/store_brand_logic.js");

test("a RD abre com o tema engenharia e o arquivo da logo existe", () => {
  const brandView = resolveStoreBrand(RD);
  assert.equal(brandView.theme, "engenharia");
  assert.ok(STORE_BRAND_THEMES.engenharia);
  assert.equal(brandView.logoImage, "assets/brand/rd-engenharia-logo.webp");
  assert.ok(fs.existsSync(path.join(__dirname, "..", brandView.logoImage)));
});

test("logo fora de assets/brand/ ou com formato estranho é ignorada (cai no emoji)", () => {
  ["https://site.com/logo.webp", "assets/products/logo.webp", "assets/brand/../x.webp", "assets/brand/logo.gif", "", null, 5].forEach((logoImage) => {
    const view = resolveStoreBrand({ businessName: "X", storeBrand: { theme: "engenharia", logoImage } });
    assert.equal(view.logoImage, "", String(logoImage));
  });
  assert.equal(resolveStoreBrand({ businessName: "X" }).logoImage, "");
});

test("a capa e o cartão da loja usam a logo; o CSS do tema existe", () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
  assert.match(read("src/screen_store_brand.js"), /brandView\.logoImage/);
  assert.match(read("src/app_router.js"), /buildStoreBrandRowMarkHtml\(business\)/);
  const css = read("styles/styles_store_brand.css");
  ["\\.brand-cover-engenharia", "\\.brand-logo-engenharia", "\\.brand-strip-engenharia", "\\.business-row-logo"].forEach((selector) => assert.match(css, new RegExp(selector)));
});

/* Avaliações do Google e WhatsApp real (Rafael, 14/12). */
const G = require("../src/store_google_reviews_logic.js");

test("avaliações do Google da RD: textos como no site, só primeiro nome, nota em texto e link do Google", () => {
  const result = G.buildStoreGoogleReviews(RD);
  assert.equal(result.code, "SUCCESS_GOOGLE_REVIEWS_BUILT");
  assert.equal(result.ratingText, "5,0 no Google · 9 avaliações");
  assert.deepEqual(result.reviews.map((review) => review.firstName), ["Rafael", "Loara", "Manoel"]);
  assert.equal(result.reviews[1].text, "Ótima empresa!");
  assert.match(result.linkUrl, /^https:\/\/www\.google\.com\/maps\//);
});

test("avaliações: sem dado, sem nota, de gente da empresa, sem texto, com nome completo ou link fora do Google", () => {
  assert.equal(G.buildStoreGoogleReviews({}).code, "ERROR_NO_GOOGLE_REVIEWS");
  assert.equal(G.buildStoreGoogleReviews(null).code, "ERROR_NO_GOOGLE_REVIEWS");
  assert.equal(G.buildStoreGoogleReviews({ googleReviews: { ratingText: "  ", reviews: [] } }).code, "ERROR_NO_GOOGLE_REVIEWS");
  const result = G.buildStoreGoogleReviews({ googleReviews: { ratingText: "5,0 no Google", linkUrl: "https://evil.example/x", reviews: [
    { name: "Ana Souza Lima", text: "Bom", isFromCustomer: true },
    { name: "Equipe", text: "Somos ótimos", isFromCustomer: false },
    { name: "Bia", text: "   ", isFromCustomer: true },
    { name: "", text: "Sem nome", isFromCustomer: true },
    { name: "Caio", text: "x".repeat(401), isFromCustomer: true }
  ] } });
  assert.deepEqual(result.reviews, [{ firstName: "Ana", text: "Bom", stars: 0 }], "só cliente, com texto, primeiro nome; sem estrelas informadas, sem estrelas desenhadas");
  assert.equal(result.linkUrl, "", "link que não é do Google some");
  const many = Array.from({ length: 9 }, (_, index) => ({ name: "N" + index, text: "t" + index, isFromCustomer: true }));
  assert.equal(G.buildStoreGoogleReviews({ googleReviews: { ratingText: "5,0", reviews: many } }).reviews.length, G.GOOGLE_REVIEWS_MAX_SHOWN);
});

test("WhatsApp: a RD abre o próprio número; loja de demonstração nunca abre o número fictício", () => {
  assert.deepEqual(L.resolveServiceWhatsappNumber(RD, ""), { code: "SUCCESS_SHOP_NUMBER", whatsappNumber: "5517997211208", isRealShop: true });
  assert.equal(L.resolveServiceWhatsappNumber(RD, "5517988887777").whatsappNumber, "5517997211208", "o número real vale mais que o de teste");
  assert.equal(L.resolveServiceWhatsappNumber(GARAGE, "").code, "ERROR_NO_WHATSAPP_NUMBER");
  assert.equal(L.resolveServiceWhatsappNumber(GARAGE, "5517988887777").whatsappNumber, "5517988887777");
  assert.equal(L.resolveServiceWhatsappNumber({ realWhatsappAuthorized: true, whatsappNumber: "123" }, "").code, "ERROR_NO_WHATSAPP_NUMBER", "número malformado não abre");
  assert.equal(L.resolveServiceWhatsappNumber({ realWhatsappAuthorized: false, whatsappNumber: "5517997211208" }, "").code, "ERROR_NO_WHATSAPP_NUMBER", "sem autorização do dono não abre");
});

test("pagamento da RD é combinado no orçamento", () => {
  assert.deepEqual(RD.paymentMethods, ["A combinar no orçamento"]);
});

/* Redes sociais (Rafael, 14/12: a página do Facebook veio no pedido). */
const S = require("../src/store_social_links_logic.js");

test("redes da RD: Facebook, Instagram e site, nessa ordem", () => {
  const result = S.buildStoreSocialLinks(RD);
  assert.equal(result.code, "SUCCESS_SOCIAL_LINKS_BUILT");
  assert.deepEqual(result.links.map((link) => link.kind), ["facebook", "instagram", "site"]);
  assert.match(result.links[0].linkUrl, /facebook\.com\/people\/RD-Engenharia\/61596747748334/);
});

test("redes: link de outro lugar, http sem https, tipo errado ou sem dado nunca aparece", () => {
  assert.equal(S.buildStoreSocialLinks({}).code, "ERROR_NO_SOCIAL_LINKS");
  assert.equal(S.buildStoreSocialLinks(null).code, "ERROR_NO_SOCIAL_LINKS");
  const result = S.buildStoreSocialLinks({ socialLinks: {
    facebook: "https://evil.example/facebook.com/x", instagram: "http://www.instagram.com/x", site: "javascript:alert(1)" } });
  assert.equal(result.code, "ERROR_NO_SOCIAL_LINKS");
  assert.deepEqual(S.buildStoreSocialLinks({ socialLinks: { facebook: "https://www.facebook.com/x", instagram: 5 } }).links.map((link) => link.kind), ["facebook"]);
});

test("estrelas: a RD mostra 5 em cada avaliação; número fora de 1 a 5 não desenha estrela", () => {
  assert.deepEqual(G.buildStoreGoogleReviews(RD).reviews.map((review) => review.stars), [5, 5, 5]);
  const odd = G.buildStoreGoogleReviews({ googleReviews: { ratingText: "5,0", reviews: [0, 6, 4.5, "5", 3].map((stars, index) => ({ name: "N" + index, text: "t", isFromCustomer: true, stars })) } });
  assert.deepEqual(odd.reviews.map((review) => review.stars), [0, 0, 0, 0, 3]);
});
