"use strict";
/* Projeto Supabase de teste (Vitrine-Cidades, São Paulo). A chave publishable é pública de propósito: quem protege os
   dados são as regras do banco (supabase/migrations). A chave secreta nunca entra no repositório.
   Só as lojas fictícias abaixo existem no banco. */
var VITRINE_SERVER_CONFIG = {
  url: "https://oasdzhpifogcohphkvyv.supabase.co",
  publishableKey: "sb_publishable_41A2XyzqGEsa1LXxnpCTgg_QlQXJEXW",
  storeSlugs: ["lanchonete-do-trevo-demo", "doces-da-dona-cida-demo", "sorveteria-geladinho-demo", "sushi-hana-demo"]
};

if (typeof module !== "undefined" && module.exports) { module.exports = { VITRINE_SERVER_CONFIG: VITRINE_SERVER_CONFIG }; }
