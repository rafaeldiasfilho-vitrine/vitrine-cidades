# Cadastro e aprovação (banco V2)

Candidato em cópia isolada sobre a árvore `d00200359b1f7f4d5a13c9dcad01e93637322ec6`. **Não aplicado em banco hospedado.**
Substitui o banco V1 (`20261223150000_cadastro.sql`) e o SQL V2 incompleto: não aplicar nenhum dos dois.

## Antes de aplicar

- A migração `20261224150000_cadastro.sql` vem depois de `20261224090000_operacao_da_loja.sql`.
- **Todo vínculo que já existe fica suspenso**, inclusive o da conta de teste. Conferida a pessoa, o operador roda
  `update public.membros set confirmado_em = now(), papel = 'proprietario' where loja_id = $1 and user_id = $2;`
- "Acabou" e "Fechado hoje" são redefinidas aqui para conferir a revogação na linha travada. Se a migração da operação
  for reaplicada depois, reaplique o trecho final desta.

## Operação

- Loja nova: o operador cria a linha em `public.lojas` (`ativa = false`, `aceita_pedidos = false`, `farmacia` correta) e o
  vínculo em `public.membros`. Ninguém cria loja nem vínculo pelo app.
- Revogar: `update public.membros set revogado_em = now() ...`. Um envio feito antes não pode mais ser aprovado, mesmo
  que o vínculo seja reconfirmado.
- Aprovar: `select private.aprovar_perfil($loja, $revisao);` Devolver: `select private.recusar_perfil($loja, $revisao);`
- A aprovação grava nome e horário semanal na loja; em alimentação, também entrega e retirada; fora de alimentação e
  varejo, desliga `aceita_pedidos`. Ela nunca ativa a loja nem liga pedidos.
- **Troca de atividade, e também a primeira aprovação de uma loja:** a aprovação desliga `aceita_pedidos` e desativa
  todos os itens (`itens.ativo = false`). Histórico e pedidos em andamento ficam. Depois de conferir o cardápio, o operador
  religa só o que vale: `update public.itens set ativo = true where id = any($1);` e
  `update public.lojas set aceita_pedidos = true where id = $2;`
- Volta: `rollback/20261224150000_volta.sql` tira o envio e a leitura pública. Os controles de vínculo ficam.

## RPC

`POST /rest/v1/rpc/cadastro` com o token da conta da loja: `p_loja`, `p_acao` (`ler`, `salvar`, `enviar`), `p_dados`,
`p_revisao`, `p_nicho`. Há um rascunho privado por nicho (0 alimentação, 1 beleza, 2 orçamento, 3 varejo, 4 farmácia) e no
máximo um enviado por loja. `salvar` exige o cadastro completo.

## Limites

- O código por e-mail foi testado só com resposta simulada. Para funcionar, precisa ser ligado no Auth, com SMTP próprio.
- Fotos não sobem: não há armazenamento de imagens. O banco só aceita referências cadastradas pelo operador.
- Cardápio, serviços e produtos aprovados ficam no perfil; não viram itens de venda em `public.itens`.
- Loja nova não aparece no catálogo do app, que ainda é fixo no código.
- Prazo de retenção e política de dados do responsável seguem sem definição.
