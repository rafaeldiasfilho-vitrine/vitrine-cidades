# Fluxo só com Claude Code (a partir de 01/01)

| Papel | Quem | Faz | Não faz |
|---|---|---|---|
| Coordenador | chat do projeto | escopo, SHA-base, separa frentes, abre o revisor | implementar; dar o próprio parecer como revisão |
| Executor | thread da tarefa | teste que falha, correção, suíte, handoff | aprovar o próprio trabalho |
| Revisor independente | thread **nova** | lê só base, diff, critérios e comandos; repete antes/depois; tenta um contraexemplo | ler o resumo do executor; corrigir o que revisa |
| Revisor humano | Gustavo | aprova o PR | |
| CI | GitHub Actions | `Testes (node --test)`, `Fluxo no navegador (iPhone simulado)`, `Revisar todas as telas` | substituir navegador real, aparelho ou banco |

O revisor é o mesmo tipo de modelo que o executor e pode repetir os mesmos pontos cegos. Por isso o parecer dele não libera merge: faltam CI do SHA exato e a aprovação do Gustavo.

## Agentes do repositório (quando ativos)
Quésia (`regression-qa`), Rui (`rules-keeper`), Sérgio (`skills-scout`) e Dona Lurdes (`dona-lurdes-revisora`). Arquivo presente não é agente carregado: confira a lista da sessão. Se não estiver, escreva "não usado". As definições de Quésia e Rui dependem do PR #114.

## O que o coordenador entrega ao revisor
`SHA/árvore-base | onde está o diff (SHA-256) | critérios de aceite | comandos | limites`. Sem conclusões, resultados ou opinião do executor.

## Revisão cega
Thread ou worktree novo não garante revisão cega: a auto-memória do Claude Code pode ser compartilhada no repositório ([onde fica](https://code.claude.com/docs/en/memory#storage-location)) e a memória do projeto é comum às threads. O executor só registra resultado em memória, handoff, issue ou PR depois do parecer. O revisor declara o que de histórico e memória tinha à vista. Não mude configuração global nem afrouxe proteção para isso.

## Parecer do revisor
`APROVA / PEDE MUDANÇA / NÃO CONSEGUIU VERIFICAR`, com o que ele mesmo rodou, o contraexemplo tentado e o que não verificou.

## Handoff do executor
`issue | base/árvore | objetivo e exclusões | arquivos | teste antes/depois | suíte | o que não foi testado | próximo passo`. Curto, com links, sem transcrição nem log inteiro.

## Prova de carga do guia
Arquivo presente não é guia carregado. Por padrão, um `CLAUDE.md`, `.claude/CLAUDE.md` ou `CLAUDE.local.md` no diretório ou acima faz o `AGENTS.md` ser ignorado ([regra](https://code.claude.com/docs/en/memory#when-claude-code-reads-agentsmd)). Registre o que de fato carregou, a versão do Claude Code e o SHA, numa sessão limpa e no ambiente em que se vai trabalhar. Se precisar dos dois arquivos, proponha `@AGENTS.md` dentro do `CLAUDE.md`, sem duplicar regras.

Caso observado em 26/12 (2.1.358, headless, nuvem): um checkout dentro da pasta temporária da sessão não carregou nem `AGENTS.md` nem `CLAUDE.md`; em pasta comum, o `AGENTS.md` carregou.
