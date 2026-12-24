"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { resolveServerModeFlag, buildServerOrderBody, mapServerOrder, describeServerRefusal } = require("../src/server_orders_logic.js");
const { buildAppOrderFromStep, isValidAppOrder } = require("../src/app_order_inbox_logic.js");
const { VITRINE_SERVER_CONFIG } = require("../data/server_config.js");

test("o modo servidor só liga pedindo, e desliga pedindo", () => {
  assert.strictEqual(resolveServerModeFlag("", null), false);
  assert.strictEqual(resolveServerModeFlag("?servidor=1", null), true);
  assert.strictEqual(resolveServerModeFlag("", "1"), true);
  assert.strictEqual(resolveServerModeFlag("?servidor=0", "1"), false);
  assert.strictEqual(resolveServerModeFlag("?servidor=10", null), false);
});

test("o corpo enviado leva o preço sem adicionais, cada adicional com o seu, e o total", () => {
  const step = { businessSlug: "lanchonete-do-trevo-demo", businessName: "Lanchonete do Trevo", deliveryMode: "delivery", paymentMethodName: "Dinheiro",
    changeForCents: 5000, itemsTotalCents: 4200, totalCents: 4700, orderWhenText: "", orderNoteText: "",
    items: [{ productSlug: "x-salada", productName: "X-salada", unitPriceCents: 1800, quantity: 2, noteText: "sem tomate",
      selectedAddons: [{ addonName: "Bacon", priceCents: 300 }] }] };
  const order = buildAppOrderFromStep(step, { customerName: "Cliente Teste", deliveryAddressLine: "Rua Fictícia, 1" }, 1000, "K7Q2").appOrder;
  const body = buildServerOrderBody(step, order);
  assert.strictEqual(body.total_centavos, 4700);
  assert.strictEqual(body.troco_para_centavos, 5000);
  assert.deepStrictEqual(body.itens, [{ item: "x-salada", quantidade: 2, preco_centavos: 1800, observacao: "sem tomate", adicionais: [{ nome: "Bacon", preco_centavos: 300 }] }]);
});

test("linha do banco vira um pedido que as telas aceitam, pelos dois caminhos", () => {
  const base = { id: "u", codigo: "AC34", cliente_nome: "C", modo: "delivery", endereco: "Rua 1", referencia: "", meio_pagamento: "Pix", troco_para_centavos: null,
    quando: "", observacao: "", total_itens_centavos: 1200, taxa_entrega_centavos: null, total_centavos: 1200, estado: "received", motivo_cancelamento: "",
    criado_em: "2026-12-23T19:00:00+00:00", atualizado_em: "2026-12-23T19:01:00+00:00" };
  const item = { linha: 1, item_slug: "sundae", nome: "Sundae", quantidade: 1, preco_unitario_centavos: 1200, adicionais: [], observacao: "", total_centavos: 1200 };
  const history = [{ estado: "received", em: "2026-12-23T19:01:00+00:00" }, { estado: "sent", em: "2026-12-23T19:00:00+00:00" }];
  const fromRpc = mapServerOrder(Object.assign({ loja: "s", loja_nome: "S", itens: [item], historico: history }, base));
  const fromRest = mapServerOrder(Object.assign({ lojas: { slug: "s", nome: "S" }, pedido_itens: [item], pedido_historico: history }, base));
  assert.deepStrictEqual(fromRpc, fromRest);
  assert.strictEqual(isValidAppOrder(fromRpc), true);
  assert.strictEqual(fromRpc.isFeeToAgree, true);
});

test("recusa do servidor vira frase em português", () => {
  assert.match(describeServerRefusal({ erro: "REVISAR", problemas: [{ codigo: "ACABOU" }, { codigo: "ACABOU" }] }), /^O pedido não foi: um item acabou\. /);
  assert.match(describeServerRefusal(null), /WhatsApp/);
});

test("as lojas do banco são as mesmas do seed, e nenhuma chave secreta está no app", () => {
  const seed = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../supabase/seed.sql"), "utf8");
  const slugs = [...seed.matchAll(/insert into public\.lojas [^\n]*values \('([^']+)'/g)].map((m) => m[1]);
  assert.deepStrictEqual(VITRINE_SERVER_CONFIG.storeSlugs.slice().sort(), slugs.sort());
  assert.match(VITRINE_SERVER_CONFIG.publishableKey, /^sb_publishable_/);
});

// 2026-12-23: contra o Supabase de verdade a consulta periódica redesenhou a tela durante o envio e ela ficou em "Enviando…".
test("bug send screen stuck on Enviando: a redraw during the send still shows the answer", () => {
  const screen = require("node:fs").readFileSync(require("node:path").join(__dirname, "../src/screen_order_send.js"), "utf8");
  assert.match(screen, /if \(!isOnScreen && window\.location\.hash === "#\/enviar"\) \{ renderOrderSendScreen\(screenRootElement\); \}/);
});
