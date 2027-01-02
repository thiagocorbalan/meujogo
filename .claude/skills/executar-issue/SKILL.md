---
name: executar-issue
description: Executa uma issue COR-NN do Linear do Meu Jogo do começo ao fim, seguindo o workflow de execução do hub — confere a Definition of Ready, lê as fontes da spec e a doc oficial das libs, cria a branch, faz TDD, roda o gate, abre a PR e para nas verificações manuais do Thiago (V1 plano, V2 preview) antes de qualquer merge. Use quando pedirem "executa a COR-NN", "pega a próxima issue", "implementa a issue X" ou "/executar-issue COR-NN".
---

# Executar uma issue do Meu Jogo

O documento que manda é `doc/meujogo/tecnico/workflow-de-execucao.md`. Leia-o inteiro antes do passo 1 e siga-o; esta skill é o roteiro operacional dele. Convenções de código: `doc/meujogo/tecnico/arquitetura-v2.md`.

Argumento: o identificador da issue (`COR-NN`). Sem argumento, pergunte qual issue.

## Dentro de uma onda

Se a issue está numa onda aprovada e em curso (skill `executar-onda`, briefing de um `wave-coordinator`), os passos abaixo valem com estas trocas:

- **V1:** a aprovação do documento da onda cobre todas as issues dela, inclusive as Urgent. O passo 6 não para.
- **Merge:** automático, sem esperar a V2, com todas as condições de "Merge automático" da `executar-onda`.
- **V2:** uma por onda, no fim. Depois do merge a issue fica em In Review; Done só com o ok da V2 da onda.
- **Subagentes:** `dev-back`, `dev-front` e `qa` de `.claude/agents/`.
- **Caminhos:** o hub é `/home/thiago/Documents/Clientes/MeuJogo/docs/`; `doc/` não existe nas worktrees.

Fora de uma onda, tudo como abaixo: V1 quando a issue pede e V2 antes de todo merge.

## Passos

1. **Linear certo.** Use só as ferramentas `mcp__linear-meujogo__*`. Chame `GetCurrentUser` com `select: {"organization": true}` e confirme o nome "Corbalan's Dev"; se for outro, pare. Nunca use o MCP `linear` (é de outra empresa).
2. **Ler a issue.** `RetrieveEntities` com `description`, `relations`, `gitBranchName` e `comments` em `selectByType`. Se o executor for "Thiago", diga isso e pare. Se houver issue bloqueante aberta, diga qual e pare.
3. **Definition of Ready.** Confira as nove seções do workflow §2 (Contexto, Fontes do hub, Fontes oficiais das libs, Escopo e fora de escopo, Critérios de aceite, Testes automatizados, Verificação manual, Dependências, Execução). Faltou alguma: comente na issue o que falta e pare.
4. **Fontes.** Leia cada fonte do hub citada (a seção inteira da spec, não só a RN) e cada página oficial citada, conferindo antes a versão da lib no `package.json`. Se a spec, a issue e o código discordarem, comente a dúvida na issue e pare.
5. **Branch.** `git fetch` e branch a partir da `origin/main` com o `gitBranchName` da issue. Mova a issue para In Progress.
6. **Plano.** Escreva um plano curto (arquivos, testes, riscos) como comentário na issue. Se a issue pede V1 ou é Urgent: avise o Thiago e **pare até ele aprovar**.
7. **Desenvolvimento por subagentes (workflow §4.1).** Você é o orquestrador e validador; não implementa. Divida o plano entre o subagente **dev back** (`apps/api`, `shared`, `engines`; skills `nestjs-best-practices`, `tdd` e, com autenticação, `better-auth-best-practices` e `better-auth-security-best-practices`) e o **dev front** (`apps/web`, `ui`; skills `next-best-practices`, `vercel-react-best-practices`, `frontend-design`, `design-taste-frontend-v1` abaixo do `DESIGN.md`, `tdd`). Cada briefing leva: critérios de aceite, fontes, arquivos permitidos, versões, o gate e "commit só local; sem push, PR nem Linear". Quem mexe no mesmo `package.json` ou no lockfile roda em sequência. Ao voltar, confira o diff contra os critérios antes de seguir. TDD continua: teste que falha, código mínimo, refatora; regra de cálculo em `engines`, contrato em `shared`, componente em `ui`.
8. **Gate local.** Lint, typecheck e os testes afetados, com o comando do agente `dev-back` ou `dev-front`. A suíte completa e o build são do CI. Rode em worktree ou clone com `export ASDF_NODEJS_VERSION=24.14.0` antes (o `.tool-versions` não é versionado). Corrija (pelo subagente) até ficar verde; não desligue regra nem pule teste.
9. **QA e autorrevisão.** Um subagente **QA** executa, num clone limpo, o que der do roteiro de verificação manual e procura borda sem teste; devolve achados, não corrige. Depois rode a skill `code-review` contra a `main`. O que for real volta para o dev, e a segunda rodada confere só o que foi corrigido.

Dúvida técnica (versão, configuração, ferramenta): resolva validando na doc oficial e no gate, registre na PR e siga. Pare só por dúvida de regra de produto ou de escopo.
10. **PR.** Push da branch e `gh pr create` com: resumo, `Closes [COR-NN](<url da issue no Linear>)`, fontes usadas, o que os testes cobrem e o roteiro de **Verificação manual** copiado da issue. Termine o corpo com a linha de atribuição pedida no sistema.
11. **Esperar o CI** e o preview. Na descrição da issue, marque cada item de **Critérios de aceite** e de **Testes automatizados** que o CI e o QA comprovaram; o que não foi comprovado fica desmarcado, com o motivo numa linha. A **Verificação manual** é do Thiago e não se marca. Mova a issue para In Review e comente o link da PR e do preview.
12. **V2.** Avise o Thiago com o roteiro e **pare**. Não faça merge sem o "ok" dele.
13. **Depois do ok.** Rebase na `origin/main` (avise antes de `--force-with-lease`), `gh pr merge --squash --delete-branch`, issue em Done com um comentário curto do que entrou. Se a issue mudou regra, contrato ou convenção, atualize o doc do hub (com `atualizado` no frontmatter).

## Nunca

- Inventar regra que não está na spec, ou ampliar o escopo.
- Push na `main`, merge sem V2 fora de uma onda, `--force` sem avisar, `--no-verify`.
- Comentário de código citando issue, spec, data ou histórico.
- Segredo em código, log, PR ou comentário.
