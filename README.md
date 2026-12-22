# Vitrine (nome provisório)

Vitrine dos comércios de cidades pequenas em um só lugar: comida, serviços, varejo e farmácias, com a farmácia de plantão do dia e comparação de preços nos cardápios (farmácia é só endereço, telefone, horário e plantão).

Este repositório tem o **protótipo clicável** usado para validar a ideia com comerciantes. Ainda não é o produto.

**Abrir o protótipo:** https://rafaeldiasfilho-vitrine.github.io/vitrine-cidades/

> Os comércios, preços e telefones são **fictícios**, com uma exceção: a **RD Engenharia** é uma empresa de verdade, usada como loja de teste, e o pedido de orçamento dela abre o WhatsApp real.
>
> Não envie mensagens a contatos reais durante os testes. O protótipo não tem servidor próprio: pedidos simulados e cadastros ficam no navegador, e não há autenticação real.

## O que o protótipo mostra

**Para o morador**
- Início com busca, farmácia de plantão, categorias, lojas abertas agora e "Sobrou hoje"
- Lojas de comida com cardápio, adicionais, observação, encomenda e esgotados; salão, oficina e engenharia com pedido de horário ou orçamento; varejo com catálogo e pergunta pelo WhatsApp
- Horário no relógio de Ibirá, com aviso se a loja confirmou o funcionamento hoje, fechou por exceção ou está de recesso
- Sacola com várias lojas: simulação de pedido pelo app (`#/enviar`), acompanhamento local (`#/meus-pedidos`) e "Pedir de novo". Também prepara mensagem para WhatsApp; o app não processa pagamento
- Demonstração de mesa por QR (`#/mesa/<loja>/<mesa>`): simula pedido, chamada de garçom e pedido da conta. Não envia nada a outro aparelho
- Diretório de farmácias (`#/farmacias`), sem compra de medicamentos. A escala do protótipo é demonstrativa, não oficial; a tela mostra fonte e data e sinaliza quando não há confirmação
- Busca por loja e por prato, com o mais barato entre os cardápios (remédios não aparecem)
- Lojas salvas (`#/minhas-lojas`), privacidade e meus dados (`#/privacidade`), ajuda (`#/ajuda`), informar erro e sugerir loja (`#/sugerir`)
- Compartilhar loja, produto e categoria, e QR code da loja
- Cartões na wallet (`#/cartoes`): só o desenho, nada é emitido

**Para o comerciante**
- Prévia da loja (`#/seu-comercio`), cadastro (`#/cadastrar-loja`) e andamento (`#/meu-cadastro`)
- Entrar sem senha (`#/entrar`): o código de demonstração aparece na própria tela
- Editor do cardápio e dos dados da loja (`#/editar-loja`)
- Painel do dono (`#/dono`): pedidos pelo app e de mesa, cliques por produto, metas, gráficos e histórico. O histórico é fictício e o que aparece muda com o plano
- Horário de hoje, recesso e esgotados (`#/painel`); em Aparência (`#/aparencia`), prévia dos efeitos e limites por plano
- Demonstração da tela do garçom (`#/garcom/<loja>`): mapa e fila de pedidos simulados, sem sincronização entre aparelhos
- Planos Grátis, Plus e Pro com lojas de exemplo (`#/planos`), o que a loja paga (`#/o-que-voce-paga`) e folheto de balcão (`#/divulgar`)

**Para o gestor da cidade**
- Painel (`#/gestor`) com cadastros novos, erros informados, sugestões e pedidos para assumir perfil
- Editor da escala de plantão (`#/gestor/plantao`)

Funciona no celular e no computador, em tema claro e escuro, e pode ser adicionado à tela inicial do celular.

## Rodar localmente
Dois cliques em `prototype/index.html`. Não precisa instalar nada.

## Testes
Precisa do Node.js 18 ou mais novo.

```bash
cd prototype
node --test tests/*.test.js
```

Os fluxos no navegador precisam do Playwright: `node tools/smoke_flow.js` (caminho principal, celular e computador) e `node tools/overnight_reload_flow.js` (turno que passa da meia-noite). O GitHub Actions roda tudo em todo PR.

Revisor de telas (a "Dona Lurdes"): `node tools/screen_patrol.js` abre todas as telas no celular e no computador, claro e escuro, toca em cada botão e link só nas variantes claras e grava um relatório em pt-BR com capturas em `prototype/revisor-saida/` (fora do git). O GitHub Actions roda em todo PR e toda segunda (`.github/workflows/revisor-de-telas.yml`), com o relatório no resumo da execução. É obrigatório: um achado grave barra o PR. No Claude Code, o agente `.claude/agents/dona-lurdes-revisora.md` roda o robô, olha as capturas como cliente e entrega a lista de bugs, sem corrigir nada.

Depois de mudar arquivos em `prototype/src`, `styles` ou `data`, rode `node tools/asset_version_stamp.js` para atualizar a versão dos arquivos no `index.html`.

## Prévia do link (WhatsApp)
Quando alguém cola o link no WhatsApp, aparece um cartão com imagem, título e descrição. Os textos e o nome ficam em `prototype/link_preview_config.json`. Para trocar o nome do produto, edite esse arquivo e rode, dentro de `prototype/`:

```bash
node tools/link_preview_sync.js --image
```

Sem `--image`, só reescreve as tags dos dois `index.html`. Com `--image`, também refaz a imagem e os ícones em `prototype/assets/` (precisa do Playwright). O WhatsApp guarda a prévia de um link por um tempo, então a mudança pode demorar para aparecer em conversas antigas.

## Documentação
- [CONTEXT](docs/CONTEXT.md): conceito, planos e decisões do produto
- [ROADMAP-TELAS](docs/ROADMAP-TELAS.md): ordem das telas
- [HANDOFF](HANDOFF.md): o que um agente de código precisa saber
- [PRD](prototype/docs/PRD.md): objetivo, regras de negócio e caminhos de erro
- [TECH_SPEC](prototype/docs/TECH_SPEC.md): stack, estrutura de pastas e contratos de dados

Autor: Rafael Dias
