# Fluxo só com Claude Code (a partir de 01/01)

| Papel | Quem | Faz | Não faz |
|---|---|---|---|
| Coordenador | chat do projeto | escopo, SHA-base, separa frentes, abre o revisor | implementar; dar o próprio parecer como revisão |
| Executor | thread da tarefa | teste que falha, correção, suíte, handoff | aprovar o próprio trabalho |
| Revisor independente | thread **nova** | lê só base, diff, critérios e comandos; repete antes/depois; tenta um contraexemplo | ler o resumo do executor; corrigir o que revisa |
| Revisor humano | quem da dupla não escreveu o PR (nos PRs do Claude na conta do Rafael, Gustavo) | aprova o PR | |
| CI | GitHub Actions | `Testes (node --test) (18)` e `(22)`, `Fluxo no navegador (iPhone simulado)`, `Revisar todas as telas` | substituir navegador real, aparelho ou banco |

O revisor é o mesmo tipo de modelo que o executor e pode repetir os mesmos pontos cegos. Por isso o parecer dele não libera merge: faltam CI do SHA exato e a aprovação humana de quem não escreveu o PR ([CONTRIBUTING](../CONTRIBUTING.md)).

Depois que o #118 entrar, CI completo inclui também o job `Regressão PostgreSQL local (sem Supabase hospedado)` e o manifesto do artefato web (`vitrine-manifestos`, gerado no job do fluxo no navegador), conferido no SHA exato. É banco descartável do CI: não prova o banco hospedado.

## Agentes do repositório (quando ativos)
Quésia (`regression-qa`), Rui (`rules-keeper`), Sérgio (`skills-scout`) e Dona Lurdes (`dona-lurdes-revisora`). Arquivo presente não é agente carregado: confira a lista da sessão. Se não estiver, escreva "não usado". As definições de Quésia e Rui dependem do PR #114.

## O que o coordenador entrega ao revisor
`SHA/árvore-base | head do candidato (commit e árvore) | onde está o diff (SHA-256) | critérios de aceite | comandos | limites`. Sem conclusões, resultados ou opinião do executor.

## Revisão cega
Worktrees e subpastas do mesmo repositório dividem a auto-memória ([onde fica](https://code.claude.com/docs/en/memory#storage-location)): o que o executor anota entra no contexto do revisor. Para revisar, use um clone separado (confira que `autoMemoryDirectory` não aponta para a mesma pasta) ou uma sessão com `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` só nela. A memória do projeto na nuvem é comum às threads e suas notas podem entrar sozinhas no contexto: o executor só registra resultado em memória, handoff, issue ou comentário de PR depois do parecer. Os testes pedidos pelo template vão na descrição do PR, que o revisor não recebe nem abre. O revisor declara o que de histórico e memória tinha à vista. Se conclusões do executor entrarem no contexto, registre a revisão como informada, não cega; se o gate exigir cega, repita numa sessão isolada. Não mude configuração global nem afrouxe proteção para isso.

## Parecer do revisor
`APROVA / PEDE MUDANÇA / NÃO CONSEGUIU VERIFICAR`, com o que ele mesmo rodou, o contraexemplo tentado e o que não verificou.

## Handoff do executor
`issue | base/árvore | head (commit/árvore) | objetivo e exclusões | arquivos | teste antes/depois | suíte | o que não foi testado | próximo passo`. Curto, com links, sem transcrição nem log inteiro.

## Prova de carga do guia
Arquivo presente não é guia carregado. Por padrão, um `CLAUDE.md`, `.claude/CLAUDE.md` ou `CLAUDE.local.md` no diretório ou acima faz o `AGENTS.md` ser ignorado ([regra](https://code.claude.com/docs/en/memory#when-claude-code-reads-agentsmd)). Para ver o que carregou, use `/context all` (seção **Memory files**) ou `claude -p ... --debug-file <arquivo>` (ler `AGENTS.md` direto exige 2.1.277 ou mais nova). Registre o resultado, a versão do Claude Code e o SHA, numa sessão limpa e no ambiente em que se vai trabalhar. Se precisar dos dois arquivos, proponha `@AGENTS.md` dentro do `CLAUDE.md`, sem duplicar regras.

Observado em 26/12 (2.1.358, headless, nuvem, head `0fb3e4755be7d32c01037dda7a95c76c6371b97c`, uma sessão por caso):
- só `AGENTS.md`: carregou, no checkout e num worktree dele;
- com `CLAUDE.md` ou só `CLAUDE.local.md`: o `AGENTS.md` não entrou;
- com `CLAUDE.md` contendo `@AGENTS.md`: entrou;
- checkout no scratchpad de uma sessão: nenhum dos dois arquivos carregou;
- checkout numa pasta temporária comum (`mktemp -d`, no head `e9d8a61e245c8849e64020199245a01a1b112785`): carregou.

Não faça o checkout no scratchpad de uma sessão. O log da 2.1.358 indica que `.artifact-work` também é ignorada; esse caso não foi testado.
