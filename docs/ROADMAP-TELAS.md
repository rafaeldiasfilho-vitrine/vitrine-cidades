# Telas como atualizações — Vitrine Cidades

Versão 0.4 · 2026-12-23 · Parte do [CONTEXT.md](CONTEXT.md). Cada item é uma atualização própria (um PR), na ordem abaixo.
Os cinco itens foram entregues no protótipo; do item 4, só o Natal. "Feito" aqui quer dizer pronto na demonstração, que roda só no navegador, e não no produto (ver a situação no CONTEXT). As próximas tarefas ficam nas issues do GitHub.

## 1. Galeria de efeitos (lógica, sem tela nova) — FEITO em 09/12

Entregue: `store_effect_logic.js` com capas (troca suave, cortina) e extras (prateleira de destaques, vídeo do prato, imagem para story); campo `storeEffects` em cada loja; farmácia sem efeito promocional. O limite por plano entrou com o item 5.

Transformar os efeitos leves que já existem em itens de uma galeria única: prateleira de destaques (hoje "Destaques da casa"), capa com fotos, vídeo do prato, imagem para story. Esteira e órbita ficam de fora (Especificação Mestra v1.1, aceita em 09/12; ver CONTEXT seção 10).
- Cada loja guarda os efeitos que escolheu (campo novo nos dados de exemplo).
- Uma lógica pura diz o que está liberado: Grátis = conjunto pequeno igual para todos; Plus = quaisquer 3; Pro = todos. Trocar é livre.
- Cada efeito diz para quais tipos de loja é "recomendado". Farmácia nunca recebe efeito de promoção.
- Testes da regra antes da tela.

## 2. Loja mostra os efeitos escolhidos — FEITO em 09/12

Entregue: a loja desenha prateleira, vídeo e story só se o comerciante ligou o efeito (não pelo plano). Esteira e órbita foram apagadas (código, estilos e testes).

A página da loja passa a desenhar os efeitos que o comerciante escolheu, e não mais os efeitos presos a cada loja de exemplo. Os efeitos deixam de ser presos a uma loja de exemplo e qualquer loja pode usar qualquer um. A esteira do Sushi Hana e a órbita do Trevo saem nesse passo.

## 3. Comerciante escolhe os efeitos no painel — FEITO em 10/12 (PR 41)

Entregue: tela "Aparência da loja" (`#/aparencia`), com capa, extras e datas comemorativas, prévia de cada efeito com as fotos da loja, selo "recomendado para o seu tipo" e aviso do que falta para o efeito aparecer. O contador do plano entrou com o item 5. As mudanças valem até recarregar (sem servidor). Farmácia só vê a capa.

## 4. Efeitos de datas comemorativas — FEITO em 10/12 só para o Natal (PR 41)

Entregue em 10/12: enfeite de Natal, só em dezembro, na galeria e na loja. Farmácia não recebe. O PR 103, ainda não mesclado, deixa de mostrar o enfeite na página da loja; a escolha em "Aparência" continua guardada. Páscoa, festa junina, Dia das Mães e outras datas ainda não existem.

## 5. Planos voltam, já no conceito novo — FEITO em 10/12 (PR 44)

Entregue: `#/planos` mostra o que cada plano libera, a chave `PLAN_SCREENS_ARCHIVED` foi desligada e "Ver como plano" voltou ao painel. Regras em `store_effect_plan_logic.js`: Grátis = só a capa suave; Plus = até 3 extras à escolha; Pro = todos, inclusive a capa cortina. Os preços entraram depois (PRs 49 e 53) e são os do protótipo, não a oferta do piloto.

## Junto, em outras frentes

- **Pedido pelo app com WhatsApp de saída secundária** e sacola com várias lojas: feito como simulação no navegador (PRs 29 e 46).
- **Painel com cliques por produto:** feito; o que aparece muda com o plano.

## Decisões em aberto (do Rafael)

- Quais efeitos formam o conjunto do Grátis (#87). Hoje o protótipo libera só a capa suave.
- Se efeito de data conta nos 3 do Plus ou é extra (#88). No código, o Natal fica fora do limite no Plus; isso não define a regra das outras datas.
- Limite de produtos do Grátis (#79): 12, com 3 fotos, na especificação; 30 no protótipo.
