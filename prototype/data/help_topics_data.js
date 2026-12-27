"use strict";
/* #/ajuda: plain answers for residents and shop owners. Everything here must match what the prototype really does. */

var HELP_TOPICS = [
  { audienceKey: "resident", question: "Como faço um pedido?", answerParagraphs: [
    "Abra uma loja, escolha os produtos e toque em “Ver sacola”. Na sacola você confere tudo, escolhe entrega ou retirada e envia o pedido.",
    "Você pode pedir em mais de uma loja de uma vez: o app separa um pedido para cada loja." ] },
  { audienceKey: "resident", question: "Como eu pago?", answerParagraphs: [
    "O app não recebe pagamento e não cobra comissão. Você combina e paga direto com a loja, do jeito que ela aceita (dinheiro, Pix, cartão na entrega...). As formas aceitas aparecem no topo de cada loja." ] },
  { audienceKey: "resident", question: "A loja está aberta agora?", answerParagraphs: [
    "Cada loja mostra se está aberta e se o horário foi confirmado hoje. Quando o horário é só o de costume, o app avisa. Na dúvida, chame a loja antes." ] },
  { audienceKey: "resident", question: "Como funciona a farmácia de plantão?", answerParagraphs: [
    "A tela “Plantão” mostra a escala informada por uma fonte, com o nome de quem conferiu e a data. Se a escala não estiver confirmada ou estiver velha, o app diz isso e não chuta. Confirme sempre por telefone.",
    "Farmácia no app é só diretório: não há pedido nem venda de remédio pelo app." ] },
  { audienceKey: "resident", question: "O que o app guarda sobre mim?", answerParagraphs: [
    "Só o que fica neste aparelho: sacola, pedidos recentes, lojas salvas e, se você marcar, nome e endereço lembrados. Em “Privacidade e meus dados” você vê tudo e apaga quando quiser." ],
    serverAnswerParagraphs: [
    "Neste teste com servidor, o pedido pelo app, com nome, endereço e itens, é gravado num banco de teste e a loja de teste lê. Use só dados inventados. Apagar no aparelho não apaga o banco." ] },
  { audienceKey: "resident", question: "Encontrei um erro ou uma loja que falta.", presentationOnly: true, answerParagraphs: [
    "Na página da loja toque em “Informar erro”. Para uma loja que não está no app, use “Sugira um estabelecimento” na tela inicial. O gestor da cidade lê tudo, sem pedir seu nome." ] },
  { audienceKey: "owner", question: "Como coloco minha loja no app?", answerParagraphs: [
    "Toque em “Tem um comércio?” na tela inicial e depois em “Quero cadastrar minha loja”. O gestor da cidade confere o cadastro. Se for aprovado, você entra com o WhatsApp cadastrado, monta o cardápio e a loja aparece na vitrine.",
    "Se preferir, o gestor pode preencher o cadastro junto com você." ] },
  { audienceKey: "owner", question: "Como entro, se não tenho senha?", answerParagraphs: [
    "Em “Entrar” você digita o WhatsApp do cadastro e recebe um código de 6 números. Na demonstração, o código aparece na própria tela; na versão de verdade ele chega por mensagem." ] },
  { audienceKey: "owner", question: "Quanto custa?", answerParagraphs: [
    "Não há comissão sobre pedidos. Os planos Grátis, Plus e Pro mudam só o que a loja pode mostrar; veja “Planos” depois de entrar." ] },
  { audienceKey: "demo", question: "Isto é de verdade?", answerParagraphs: [
    "Não ainda. É uma demonstração: lojas, preços e telefones são fictícios, menos os da RD Engenharia, que é real, e tudo o que você faz fica só neste aparelho porque o app ainda não tem servidor." ] }
];
var HELP_AUDIENCE_TITLES = { resident: "Para quem pede", owner: "Para quem tem loja", demo: "Sobre a demonstração" };

if (typeof module !== "undefined" && module.exports) { module.exports = { HELP_TOPICS: HELP_TOPICS, HELP_AUDIENCE_TITLES: HELP_AUDIENCE_TITLES }; }
