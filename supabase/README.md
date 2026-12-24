# Pedidos pelo app: banco de dados (Supabase)

Aplicado no projeto de teste `vitrine-cidades` (São Paulo). No app, só funciona no modo de teste:
abrir com `?servidor=1` (e `?servidor=0` para voltar à demonstração). Sem isso nada muda na tela.
O app só informa o pedido à loja: não cobra, não processa pagamento, não marca como pago. Farmácia não recebe pedido.

## O que há aqui
- `migrations/`: tabelas, regras de quem vê o quê e as funções que gravam.
- `seed.sql`: as 4 lojas de comida **fictícias** (gerado por `node supabase/gerar-seed.js`).
- `tests/`: `node --test supabase/tests/pedidos.test.js` sobe um Postgres descartável (precisa do PostgreSQL 15+; `PG_BIN` se não estiver em `/usr/lib/postgresql/16/bin`). Não entra no CI ainda.

## Quem faz o quê
| Quem | Como entra | Pode |
|---|---|---|
| Visitante | sem login | ver lojas e cardápio |
| Cliente | sessão anônima do Supabase | enviar pedido, ver só os seus, desistir de envio sem resposta |
| Lojista | conta própria ligada à loja em `membros` | ver os pedidos da sua loja, mudar o estado, marcar "Acabou" |

Ninguém grava direto nas tabelas; tudo passa por `enviar_pedido`, `consultar_tentativa`, `abandonar_tentativa`,
`mudar_estado_pedido` e `marcar_acabou`.

## Para ligar (quando o projeto `vitrine-cidades` existir)
1. Aplicar a migração e o seed só nesse projeto.
2. Em Authentication, ligar **Anonymous sign-ins**.
3. Lojista de teste: criar o usuário em Authentication > Users e ligar à loja:
   `insert into public.membros select id, '<id do usuário>' from public.lojas where slug = 'lanchonete-do-trevo-demo';`
4. O app usa só a URL do projeto e a chave *publishable* (podem ficar no código). A chave secreta nunca entra no repositório.

## Falta, antes de lojas reais
- Prazo para apagar nome e endereço dos pedidos (LGPD) e a rotina que apaga.
- CAPTCHA no login anônimo: o freio de 10 pedidos por hora vale por sessão, e sessão nova se cria de novo.
- Como o lojista entra de verdade (e-mail com código precisa de um serviço de envio de e-mail próprio).
- Aviso de pedido novo com a tela fechada.
- Painel para a loja cadastrar cardápio, horário e "fechado hoje" no banco.
- Projeto grátis pausa depois de uma semana parado.
