# Vitrine Cidades — instruções para agentes

## Comece pelo menor contexto útil
- Identifique issue, escopo autorizado, branch/SHA e árvore de trabalho. Confira se outra frente já toca os mesmos arquivos (CONTRIBUTING.md). Não confunda main, develop, PR e cópia candidata.
- Declare objetivo, fora de escopo, oráculo (teste que detecta erro) e confirmação final. Procure primeiro com `rg`/`git grep`, depois leia a função e o teste relevantes. Use [mapa por tarefa](docs/AI-MAP.md) se não souber onde começar. Não carregue HANDOFF, histórico, assets, logs completos ou todos os arquivos por padrão.
- Decisões: `docs/CONTEXT.md`; contratos e falhas: `prototype/docs/PRD.md` e `prototype/docs/TECH_SPEC.md`. Leia seções pertinentes; HANDOFF.md é histórico/índice de contratos, não prova do estado atual. Conflito entre regra, código e issue: registre, não invente decisão.

## Código que se mantém simples
- HTML/CSS/JS clássico, sem dependências de runtime novas. Preserve contrato, comportamento, ordem dos scripts, acesso web e compatibilidade; identificadores descritivos em inglês, interface pt-BR.
- Separe funções puras `*_logic.js`, estado `*_state.js` e tela `screen_*.js`; nomes únicos pesquisáveis, saídas explícitas e guard clauses. Revise arquivos acima de 200 linhas por responsabilidade; 100–150 é referência, não meta de minificação. Uma tarefa pequena em cópia/branch própria, sem refatoração lateral. Não mova/renomeie em massa nem reescreva antes do MVP.

- Comentário com motivo, restrição ou issue fica; saia só a redundância óbvia. Função exportada que você tocar ganha JSDoc (entradas, saída, códigos de erro), sem TypeScript.
- Regra realmente igual tem uma implementação e um teste de equivalência; semelhança não basta para abstrair. Relógio, transporte e armazenamento entram por parâmetro quando o teste precisar, sem framework novo.
- Erros com código curto. Log estruturado e curto, sem nome, endereço, telefone, token ou dado de pedido.

## Gates
- Bug: teste que falha na base e passa no candidato; regra nova: caso normal e erros. Preserve testes existentes. Em `prototype/`: `node --test tests/*.test.js`; carimbe após alterar JS/CSS/dados com `node tools/asset_version_stamp.js`; tela: navegador 390/1280 claro/escuro. CI/DB: confira workflow e contratos reais, sem instalar/testar hospedado por suposição.
- Farmácia apenas diretório; Vitrine informa forma de pagamento, não cobra. Dados fictícios, sem mensagem/OTP/pedido real, credenciais ou acesso ampliado. Não altere produção, mescle ou publique sem critérios e autorização.
- Quem implementa não revisa. Papéis, revisor independente e handoff: [fluxo só com Claude](docs/CLAUDE-WORKFLOW.md).
- Antes de concluir: diff restrito, testes executados/limites, SHA e próximos passos. Compartilhe resumo curto com links para evidências e issues; não cole transcrições/logs inteiros. Consulte agentes/skills só quando úteis e realmente disponíveis; revisão independente para mudanças críticas.
