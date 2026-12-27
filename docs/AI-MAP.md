# Mapa de leitura da Vitrine

Abra apenas a linha relativa à tarefa. Caminhos abaixo são pontos de partida, não lista de todos os arquivos; confira a árvore efetiva e os chamadores com `rg -n` ou `git grep -n`. Código fonte em `prototype/src/`, testes em `prototype/tests/`, CSS em `prototype/styles/`. As fontes de regra são `docs/CONTEXT.md` e, conforme o caso, `prototype/docs/PRD.md` / `prototype/docs/TECH_SPEC.md`.

| Tarefa | Primeiro ponto de leitura | Oráculo inicial |
|---|---|---|
| Home, busca, rotas | `screen_home.js`, `screen_category_and_search.js`, `route_parsing_logic.js` | `price_comparison_logic.test.js`, `route_parsing_logic.test.js` |
| Página de comércio / alimentação, serviços, varejo | `screen_business_page.js`, `screen_service_page.js`, `screen_retail_page.js` | `service_shops.test.js`, `retail_shops.test.js`, `store_profile.test.js` |
| Sacola, checkout, envio | `cart_logic.js`, `cart_state.js`, `screen_cart_checkout.js`, `screen_order_send.js`; siga os helpers usados | `cart_logic.test.js`, `multi_store_order.test.js`, `checkout_form_logic.test.js` |
| Painel lojista e Hoje | `screen_owner_dashboard.js`, `merchant_dashboard_logic.js`, `screen_owner_daily.js` | `merchant_dashboard_logic.test.js`, teste da operação pertinente |
| Horário, plantão | `city_clock_logic.js`, `business_hours_logic.js`, `operating_status_logic.js`, `pharmacy_duty_logic.js`, `screen_pharmacy_duty.js` | `city_clock_logic.test.js`, `business_hours_logic.test.js`, `operating_status_logic.test.js`, `pharmacy_duty_logic.test.js` |
| Cadastro, login, privacidade | `store_signup_logic.js`, `screen_store_signup.js`, `screen_login.js`, `screen_privacy.js` | `store_signup.test.js`, `profile_claim.test.js` e testes de sessão existentes na base |
| Aparência e QR | `store_accent_logic.js`, `screen_store_brand.js`, `qr_code_logic.js` | `store_brand.test.js`, `qr_code_logic.test.js`, `design_refresh_guard.test.js` |
| Cache, links, release | `prototype/index.html`, `prototype/sw.js`, `prototype/tools/asset_version_stamp.js` | guardas/versionamento e `prototype/tools/smoke_flow.js` |
| Banco/pedidos reais | na branch que inclui `supabase/migrations/` e `supabase/tests/`: leia apenas contrato/RPC e cliente correspondentes; confira a existência antes | banco descartável com políticas, concorrência, idempotência, revogação e backup; nunca confundir com ambiente real |

## Fluxo recomendado para uma tarefa
1. Uma issue, um responsável, uma branch ou cópia isolada. `git status --short`, `git rev-parse HEAD`, busca de símbolo, leitura por trechos.
2. Propor mudança por responsabilidade. Em refatoração: fixture/oráculo e equivalência antes/depois, não alterar visual ou dados. Evitar minificar, trocar stack e criar camada/skill sem necessidade.
3. Teste focal durante edição; suíte completa apenas no fechamento do slice (logs completos em arquivo, saída curta com falhas e totais). Carimbo e navegador conforme escopo. Em lote de PRs, validar árvore final, não somar contagens de candidatos.
4. Handoff: `issue | base/árvore | objetivo/limites | arquivos | teste antes/depois | o que não foi testado | próximo passo`. Nova sessão com isso e links quando a anterior perdeu contexto. Não reler toda a conversa.

Princípios resumidos a partir dos estudos de Fábio Akita (Flow #588/#663): objetivo e exclusões claros, oráculo e confirmação, divisão por responsabilidade, regressões permanentes, segunda revisão quando importa, contexto sob demanda. Não pressupor rankings/preços de modelos nem prometer economia de tokens sem medir. Um mapa ajuda a localizar; não substitui a leitura do código ou aprovação humana.
