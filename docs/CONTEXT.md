# CONTEXT — Vitrine Cidades (nome provisório)

Versão 0.4 (rascunho) · 2026-12-23 · Camada enxuta e viva do conceito.
A referência profunda continua em `prototype/docs/PRD.md`, `prototype/docs/TECH_SPEC.md` e no documento de projeto local.
Onde aparece **❓ Rafael decide**, a resposta é só dele; o resto é a melhor leitura até aqui.

## Situação em 23/12: o que é protótipo e o que ainda é proposta

- **Protótipo:** tudo roda no navegador de quem testa. Aparência da loja, cadastro, login e pedidos são locais; nada passa para outro aparelho.
- **Ainda não existe:** pedido real pelo servidor, autenticação real, estoque sincronizado e plano pago. O servidor de pedidos é um candidato à parte (PR 105, rascunho), ainda não liberado.
- **Publicado:** o site mostra o `main`, de 15/12 (commit `881a8b7`). O que entrou depois está só no `develop`. Atualizar esta linha a cada publicação, com o commit final.
- **Preços, limites e efeitos por plano** citados aqui são os gravados no código do protótipo, não a oferta comercial do piloto.
- **Identidade:** "Vitrine" é nome provisório, sobre a base visual neutra.

## 1. Essência

O comércio de uma cidade pequena, num lugar só. Um app por cidade onde o morador acha quem está aberto, vê o cardápio e pede, e onde o comerciante tem uma vitrine com a cara dele, sem pagar comissão.

## 2. Para quem (os dois lados)

O app tem dois lados, e **os dois precisam ver que ele resolve o problema deles**.

| | Morador | Comerciante |
|---|---|---|
| Problema hoje | O comércio está espalhado: pede o número de cada loja, procura no Instagram, pede o cardápio no WhatsApp de cada um, não sabe quem está aberto. | Responde as mesmas perguntas o dia todo ("tá aberto?", "manda o cardápio", "quanto é?"), anota pedido bagunçado, e o iFood cobra caro ou nem chega na cidade. |
| O que o app entrega | Tudo da cidade num lugar: aberto agora, cardápio com preço, pedido montado, farmácia de plantão. | A vitrine responde por ele; o painel organiza os pedidos e mostra o que chama atenção (contador de cliques). |

**Ordem de lançamento:** primeiro as lojas (o plano Grátis enche a vitrine sem custo), depois o morador, que vem porque as lojas estão lá. É o "começo frio" de todo app de dois lados.

## 3. Como a loja se apresenta: galeria de efeitos

- Existe **uma galeria única de efeitos de apresentação**, só com efeitos leves que não atrasam a leitura: capa suave, capa cortina, "Destaques da casa", vídeo do prato, imagem para story, enfeite de Natal e os que vierem. A esteira e a órbita saíram da galeria (decisão de 09/12, seção 10).
- **Quem escolhe o efeito é o comerciante**, em "Aparência da loja" (`#/aparencia`). A galeria mostra primeiro os que combinam com o tipo da loja ("recomendado para lanchonete"), mas o tipo da loja não limita a escolha; o plano limita (seção 4).
- **Trava só onde a lei ou a lógica pedem:** farmácia não usa efeito de promoção (RDC 44/2009) nem enfeite de data; já é assim no código.
- Cada loja tem a sua capa própria, em todos os planos (sem toldo igual para todos).

## 4. Planos (todos sem comissão)

| | Grátis | Plus | Pro |
|---|---|---|---|
| Preço por mês (no protótipo) | R$ 0 | R$ 140 | R$ 200 |
| Efeitos (no protótipo) | Só a capa suave, igual para todas as lojas | Capa suave e **até 3 extras** à escolha | **A galeria inteira**, inclusive a capa cortina |
| Painel | Hoje e a semana | + o mês e os cliques | + relatórios e planilha |

- O dono troca os efeitos quando quiser, sem limite de trocas.
- **Efeitos de datas comemorativas** só ficam disponíveis no mês da data. Só o de Natal foi feito, para Plus e Pro. O PR 103, ainda não mesclado, deixa de mostrar o enfeite na página da loja e mantém só a escolha em "Aparência".
- ❓ **Rafael decide (#87):** quais efeitos formam o conjunto final do Grátis.
- ❓ **Rafael decide (#88):** os efeitos de data entram no limite de 3 do Plus, ou são extras? No código do protótipo o Natal fica fora do limite; isso não vale como regra para outras datas.
- ❓ **Rafael decide (#79):** limite de produtos do Grátis. A especificação prevê até 12 produtos e 3 com foto; o protótipo usa até 30 (Plus 150, Pro sem limite).
- Os preços do protótipo são de 10/12. Nenhum plano é cobrado, e eles não são a oferta do piloto.

## 5. O que o app NÃO é

- Não cobra comissão por pedido.
- Não faz entrega: quem entrega é a loja.
- Não recebe pagamento: o morador paga direto na loja.
- Não promove remédio nem recebe receita: farmácia é só diretório (endereço, telefone, horário, plantão), sem lista de remédios, preço, comparação ou entrega, até parecer jurídico e sanitário.
- Não chama clique de venda: o painel conta só o pedido que o dono marcou como entregue.

## 6. Como o pedido chega

- **O caminho principal é pelo app:** o morador envia o pedido, o comerciante recebe e responde no painel.
- **WhatsApp é a saída secundária:** a mesma mensagem pronta continua disponível para quem preferir.
- A sacola aceita itens de várias lojas de uma vez.
- No protótipo isso é simulado (caixa de pedidos no painel). Para valer de verdade precisa servidor, login do comerciante, aviso no celular e cuidado com a LGPD.

## 7. Hipótese a validar

Se o comércio da cidade estiver junto num app, com vitrine bonita e sem comissão, o comerciante entra (e parte paga para se apresentar melhor), e o morador passa a abrir o app em vez de caçar número e Instagram.

**Como saber:** comerciantes da cidade piloto aceitando a vitrine Grátis; parte deles querendo Plus/Pro depois de ver os efeitos; moradores voltando ao app.

## 8. Ainda em aberto (fora deste rascunho)

Nome do produto; oferta comercial do piloto (preços e limites); parecer jurídico da farmácia; hospedagem do produto pago (não pode ser o GitHub Pages).

## 9. Telas como atualizações

As telas de planos voltaram em 10/12, já neste conceito: `#/planos`, a faixa de plano na loja e "Ver como plano". O que foi entregue e o que falta está em [ROADMAP-TELAS.md](ROADMAP-TELAS.md).

## 10. Especificação Mestra v1.1 (09/12)

O Rafael trouxe a **Especificação Mestra v1.1** (documento longo de produto, cópia no projeto) e aceitou, em 09/12, as recomendações para os seis pontos em que ela e este CONTEXT se contradiziam. A comparação completa está em `especificacao-mestra/comparacao-com-o-prototipo.md`, nos arquivos do projeto.

1. **Pedido:** continua o pedido pelo app com a sacola de várias lojas (a especificação não conhecia essa decisão). Os toques do dono ("aceitar", "saiu", "entregue") são os "estados marcados pelo comerciante" que a especificação pede, e nada vira venda sem esse toque.
2. **Efeitos:** a galeria continua, só com efeitos leves. Esteira e órbita saem (a especificação as proíbe pelo nome).
3. **Visual:** o esqueleto do app passou para a base neutra da especificação (fundo quase branco, botão escuro, letra Inter, contraste conferido). A cor fica na capa de cada loja. Feito em 09/12 (PR 34).
4. **Planos:** voltaram ao protótipo em 10/12, com os preços e efeitos da seção 4. O QR da loja é grátis. O limite de produtos do Grátis segue em aberto (seção 4).
5. **Farmácia:** só diretório (feito em 09/12).
6. **Painel do dono:** sem a palavra "venda" (feito em 09/12).

Onde a especificação e este CONTEXT discordarem em algo que não está nesta lista, vale a especificação nas regras de segurança e confiança (farmácia, dados pessoais, números do painel, horário confirmado) e vale este CONTEXT no que a especificação não conhecia (pedido pelo app, sacola, galeria).
