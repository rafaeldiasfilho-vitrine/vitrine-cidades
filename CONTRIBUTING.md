# Como a dupla trabalha

Gustavo e Rafael mexem no mesmo protótipo. Estas regras existem para ninguém fazer o mesmo trabalho em dobro nem quebrar o que o outro fez.

## 1. Toda mudança começa numa issue
- Antes de começar, a tarefa precisa existir como issue. Use os modelos "Tarefa" ou "Bug".
- Quem vai fazer se atribui à issue e a move para "Fazendo" no quadro [Vitrine Cidades](https://github.com/orgs/rafaeldiasfilho-vitrine/projects/2). A partir daí ela é dessa pessoa.
- Issue sem responsável está livre: quem pegar primeiro se atribui.

## 2. Um ramo e um PR por issue
- O ramo sai do `develop` atualizado.
- O PR aponta para o `develop`, nunca direto para o `main`.
- A descrição traz `Issue: #<número>`. PR para o `develop` não fecha a issue sozinho; quando for útil, ligue a issue em **Development**, na lateral do PR.
- Depois de aprovar, quem revisou move a issue para "Pronto" no quadro.
- PR ainda em andamento fica como rascunho.

## 3. Antes de pedir revisão
Dentro de `prototype/`:
- `node --test tests/*.test.js` passando.
- Mudou algo em `src/`, `styles/` ou `data/`: rodar `node tools/asset_version_stamp.js`.
- Mudou tela: conferir no celular (390 px) e no computador, claro e escuro.
- Correção de bug vem com um teste que falha antes e passa depois.

## 4. Revisão e merge
O GitHub só deixa entrar no `develop` e no `main` com:
- 1 aprovação de quem não escreveu o PR. Um commit novo depois da aprovação pede aprovação de novo.
- Os checks obrigatórios passando: `Testes (node --test) (18)`, `Testes (node --test) (22)`, `Fluxo no navegador (iPhone simulado)` e `Revisar todas as telas`.

Quem revisa aprova ou pede mudanças. Quem faz o merge depois de aprovado é decisão da dupla, PR a PR.

## 5. Publicar no site
O site (GitHub Pages) mostra o `main`. Publicar é um PR do `develop` para o `main`, feito só com o OK dos dois.

## 6. Com o Claude
- Diga o número da issue no pedido.
- Commit, push e PR só com o OK de quem pediu.
- Comércios, preços e telefones do protótipo são fictícios. A exceção é a RD Engenharia, loja de teste com dados reais, enquanto o #94 estiver em aberto.
