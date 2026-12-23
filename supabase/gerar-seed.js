"use strict";
/* Gera supabase/seed.sql com as lojas de comida FICTÍCIAS da demonstração. Uso: node supabase/gerar-seed.js */
var fs = require("fs");
var path = require("path");
var vm = require("vm");

var context = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../prototype/data/demo_food_businesses_data.js"), "utf8") +
  "\nthis.stores = DEMO_FOOD_BUSINESSES;", context);

function quote(text) { return "'" + String(text).replace(/'/g, "''") + "'"; }
function json(value) { return quote(JSON.stringify(value)) + "::jsonb"; }

var lines = ["-- Gerado por gerar-seed.js. Só lojas fictícias. Rodar de novo não duplica nem desfaz o que a loja mudou."];
context.stores.forEach(function (store) {
  lines.push("insert into public.lojas (slug, nome, faz_entrega, faz_retirada, taxa_entrega_centavos, meios_pagamento, horarios) values (" +
    [quote(store.businessSlug), quote(store.businessName), Boolean(store.deliveryAvailable), Boolean(store.pickupAvailable),
      Number.isInteger(store.deliveryFeeCents) ? store.deliveryFeeCents : "null",
      "array[" + store.paymentMethods.map(quote).join(", ") + "]", json(store.weeklyHours)].join(", ") +
    ") on conflict (slug) do nothing;");
  store.menuSections.forEach(function (section) {
    section.products.forEach(function (product) {
      var addons = (product.addons || []).map(function (addon) { return { nome: addon.addonName, preco_centavos: addon.priceCents }; });
      lines.push("insert into public.itens (loja_id, slug, nome, preco_centavos, adicionais, acabou) select id, " +
        [quote(product.productSlug), quote(product.productName), product.priceCents, json(addons), Boolean(product.soldOut)].join(", ") +
        " from public.lojas where slug = " + quote(store.businessSlug) + " on conflict (loja_id, slug) do nothing;");
    });
  });
});
fs.writeFileSync(path.join(__dirname, "seed.sql"), lines.join("\n") + "\n");
console.log(context.stores.length + " lojas");
