---
name: executar-onda
description: Executa uma onda inteira do Meu Jogo v2 só com subagentes, com uma aprovação e uma V2 por onda — documento de onda no spec-workflow, aprovação no dashboard, specs por issue, um wave-coordinator por passo, QA, code review, PR, merge automático, V2 da onda e handoff. Use quando pedirem "executa a onda N", "toca a onda", "continua a onda", "/executar-onda N", ou ao retomar de um handoff com uma onda em curso no `wave-run.json`. Para uma issue solta, use executar-issue.
---

# Executar uma onda

Você é a **sessão principal**: fala com o Thiago, abre um coordenador por passo e vigia o próprio contexto. Não lê código, não implementa, não testa, não corrige.

## Caminhos

**`PROJECT_PATH` = `/home/thiago/Documents/Clientes/MeuJogo/spec-workflow`**
**`SPEC_ROOT` = `/home/thiago/Documents/Clientes/MeuJogo/spec-workflow/.spec-workflow`**

Este é o único lugar das skills que define as duas pastas. Abaixo e nas outras skills elas aparecem pelo nome; nos briefings, escreva o caminho já resolvido, porque os agentes só o conhecem por ali. Toda chamada das ferramentas `mcp__spec-workflow__*` leva `projectPath` com o `PROJECT_PATH`: sem isso, a ferramenta usa a pasta do repo.

| O quê | Caminho |
|---|---|
| Specs de onda e de issue | `SPEC_ROOT/specs/` |
| Estado da execução | `SPEC_ROOT/wave-run.json` |
| Hub de documentos (`HUB`) | `/home/thiago/Documents/Clientes/MeuJogo/docs/` |
| Plano das ondas (ordem, pares, decisões) | `HUB/meujogo/tecnico/plano-execucao-em-ondas.md` |
| Workflow de execução | `HUB/meujogo/tecnico/workflow-de-execucao.md` |
| Spec canônica | `HUB/meujogo/specs/especificacao-v2.md` |
| Regras do projeto | `/home/thiago/dev/meujogo/CLAUDE.md` |
| Worktrees | `/home/thiago/dev/meujogo-wt/<branch>` |

`doc/`, `CLAUDE.md` e o spec-workflow estão fora do git: não existem nas worktrees nem no clone do QA. Todo briefing leva caminho absoluto. `packages/ui/DESIGN.md` e `apps/api/AGENTS.md` são versionados e existem em toda worktree.

## Quem manda em conflito

Spec do hub, depois a issue no Linear, depois os documentos do spec-workflow. O spec-workflow é local e descartável: decisão que dura vai para o hub.

## Papéis

| Agente | Faz | Não faz |
|---|---|---|
| Sessão principal | Abre um coordenador por passo; leva ao Thiago aprovação, dúvida e V2; faz o handoff | Ler código, implementar, testar, corrigir |
| `wave-coordinator` | Specs, briefings, distribuição, conferência dos critérios, achados, code review, PR, merge, Linear, docs do hub | Escrever código do produto, corrigir achado |
| `dev-back`, `dev-front` | Código e testes (TDD), gate local verde, commit local | Push, PR, Linear, docs |
| `qa` | Roteiro automatizável, permissões e bordas | Corrigir |

## Estado da execução

`wave-run.json` diz qual sessão conduz a onda. O hook `.claude/hooks/wave-context-limit.mjs` só age com `status: "running"` e `owner_session` igual ao id da sessão.

```json
{"wave":1,"step":0,"status":"running","owner_session":"<id ou null>","limit_pct":30,"sessions_without_progress":0,"updated_at":"<ISO>"}
```

| `status` | Significado |
|---|---|
| `running` | A dona está executando |
| `waiting_approval` | Documento da onda à espera do Thiago |
| `waiting_v2` | App no ar, à espera do teste do Thiago |
| `released` | A dona soltou para a sucessora; `owner_session` é `null` |
| `stopped` | Parado; só volta com ordem do Thiago |

- `step` é o passo em curso; `0` é a fase do documento e das specs.
- O id da sessão está em `$CLAUDE_CODE_SESSION_ID`.
- **Assumir** só num destes casos:
  - o arquivo não existe ou está em `released`;
  - está em `stopped` e o Thiago mandou retomar: zere `sessions_without_progress`;
  - a dona não aparece em `claude agents --json` (campo `sessionId`) ou aparece lá como `done` ou `failed`, ou o Thiago mandou trocar de sessão.
- Ao assumir com aprovação ou V2 pendente, use `waiting_approval` ou `waiting_v2`, não `running`, confira se a resposta já veio e, se não, só lembre o Thiago do que falta e espere.
- Antes de assumir de uma dona que caiu em `running`, confira o que ficou pela metade: PRs, worktrees e `findings.md` do passo.
- Com outra dona ainda ativa, não execute nada: diga qual sessão é e pare.
- Só a sessão principal escreve neste arquivo, sempre com `updated_at` novo:

```bash
RUN="<SPEC_ROOT>/wave-run.json"
jq --arg id "$CLAUDE_CODE_SESSION_ID" --arg now "$(date -Is)" \
  '.owner_session=$id | .status="running" | .updated_at=$now' "$RUN" > "$RUN.tmp" && mv "$RUN.tmp" "$RUN"
```

Ao abrir uma onda nova (arquivo ausente, ou a onda anterior encerrada), escreva o arquivo inteiro:

```bash
RUN="<SPEC_ROOT>/wave-run.json"
jq -n --argjson wave "<N>" --arg id "$CLAUDE_CODE_SESSION_ID" --arg now "$(date -Is)" \
  '{wave:$wave, step:0, status:"running", owner_session:$id, limit_pct:30, sessions_without_progress:0, updated_at:$now}' > "$RUN"
```

## Fluxo

```mermaid
flowchart TD
  A["Issues da onda com DoR completa"] --> B["Documento da onda"]
  B --> C{"Thiago aprova no dashboard"}
  C -- ajustes --> B
  C -- aprovado --> D["Specs por issue"]
  D --> E["Um wave-coordinator por passo"]
  E --> F["QA e code review"]
  F -- "achado que bloqueia" --> E
  F -- ok --> G["PR, CI, rebase e squash merge"]
  G --> H{"Mais passos?"}
  H -- sim --> E
  H -- não --> M["Uma PR com os achados baixos"]
  M --> I["App local e lista da V2"]
  I --> J{"Thiago testa"}
  J -- falhou --> K["PR de correção"] --> I
  J -- ok --> L["Done, handoff, próxima onda"]
```

### 1. Documento da onda

1. Confira o checkout principal, `/home/thiago/dev/meujogo`: na `main`, sem alteração em arquivo versionado e atualizado (`git pull --ff-only`), porque as skills, os agentes e o hook são lidos dele. Confira também que o `wave-context-limit.mjs` está em `PostToolUse` e `Stop` no `.claude/settings.local.json`. Se algo faltar, relate ao Thiago antes de seguir. Depois assuma o `wave-run.json` (`step: 0`).
2. Monte a onda com **5 a 6 issues**. Uma onda maior do plano se divide, e o Thiago aprova a divisão no documento. Issue que pede mais de uma PR ou prova técnica antes (como foi o modo sem internet) fica fora, com plano próprio.
3. Abra um `wave-coordinator` para escrever em `SPEC_ROOT/specs/wave-N-<nome>/`, com os templates de `SPEC_ROOT/user-templates/`:
   - `requirements.md`: escopo, regras (RN/UC), contratos, schema, ordem dos passos e as decisões que faltam do Thiago, cada uma com recomendação. É o que ele aprova.
   - `tasks.md`: uma linha por issue, o placar no dashboard.

   O coordenador confere antes a DoR das issues e as relações de bloqueio. Issue que falta no Linear nasce aqui, com as nove seções.
4. O dashboard roda na **porta 5050** (`curl -sI http://localhost:5050`); a 5000 é da API. Fora do ar, siga o `SPEC_ROOT/README.md`: ele tem o comando para subir e o registro do projeto, que se repete a cada início.
5. O pedido de aprovação sai pela ferramenta `approvals` do spec-workflow. Ela valida o Markdown como MDX: `<` e `{` soltos no texto reprovam o documento.
6. Ponha `waiting_approval`, avise o Thiago com o link `http://localhost:5050/#/approvals?id=ID` e **pare**. Monte o link com o id: o que a ferramenta devolve pode vir com a porta 5000. A aprovação é a que consta no `approvals`; mensagem de agente não vale. Com ajustes pedidos, volte a `running` e ao item 3.

### 2. Specs por issue

Com a onda aprovada, ponha `running` e abra um `wave-coordinator` para gerar `SPEC_ROOT/specs/cor-NN-<slug>/`:

- `tasks.md`: sempre, apontando para os critérios de aceite da issue.
- `design.md`: com schema, rota nova, engine, tempo real ou escolha de lib.
- `requirements.md`: só com fluxo de vários estados ou regra a detalhar.

Elas seguem a aprovação da onda, sem aprovação própria. Se uma spec contrariar o documento da onda, pare e chame o Thiago.

### 3. Passos

Para cada passo da ordem aprovada, em sequência:

1. Atualize `step` e abra **um** `wave-coordinator` novo com o briefing abaixo. Nunca dois ao mesmo tempo.
2. Encerre o turno e espere o relatório; o término do subagente acorda a sessão.
3. Confira só o relatório: PRs mergeadas, CI, achados abertos, issues em In Review, dúvidas. O passo termina quando cada issue dele está na `main` ou parada com a dúvida registrada.
4. Issue parada: anote no `tasks.md` da onda, pelo coordenador seguinte, e leve a dúvida ao Thiago. Ela e as que dependem dela ficam de fora até a resposta e voltam num passo próprio.
5. Alguma issue entrou na `main`: `sessions_without_progress: 0`. Siga para o próximo passo com o que não depende de issue parada. Sem nada que possa andar, vale "Quando parar".

Briefing do coordenador, com os caminhos resolvidos:

```text
Onda N, passo P: COR-AA (faixa A) e COR-BB (faixa B).
projectPath das ferramentas spec-workflow: <PROJECT_PATH>
Documento da onda: <SPEC_ROOT>/specs/wave-N-<nome>/requirements.md
Specs: <SPEC_ROOT>/specs/cor-AA-<slug>/ e <SPEC_ROOT>/specs/cor-BB-<slug>/
Hub: /home/thiago/Documents/Clientes/MeuJogo/docs/
Do passo anterior: <limites conhecidos e achados que afetam este>
Devolva: PRs e estado, achados abertos, dúvidas para o Thiago, o que mudou no hub.
```

### 4. Achados baixos e V2 da onda

Depois do último passo, um `wave-coordinator` resolve os achados `no fim da onda` de todas as issues numa PR só, com uma rodada de QA e code review. O que não valer a correção fica `aceito`, com o motivo, e entra nos limites conhecidos do `delivery.md`.

1. Um `wave-coordinator` fecha o `delivery.md`, sobe o app local e publica a lista única de testes como artifact privado, montada a partir do `delivery.md`. O app sobe do checkout principal, que é onde está o `apps/api/.env`:
   - Em `/home/thiago/dev/meujogo`, na `main` e sem alteração em arquivo versionado: `git pull --ff-only`. Se não estiver assim, pare e relate.
   - Rode `make up` ali, não numa worktree. Num reteste, rode de novo: ele aplica dependência e migração novas. Para o login com o Google ou o celular por cabo, `make up-localhost`.
   - Ninguém abre o `.env`. Faltando variável, o comando diz o nome: peça ao Thiago. Se o `make up` for negado, peça que ele rode.
   - Porta ocupada por processo que não é do app: não encerre, relate.
   - Confira com `make ps` que tudo está `healthy` e anote no `delivery.md` o modo e os endereços.
   - Os volumes `meujogo_*` guardam os dados de teste do Thiago: não apague.
2. Ponha `waiting_v2`, entregue o link e **pare**.
3. O que falhou vira PR de correção, por um coordenador novo com `running`; depois volte ao item 1.
4. Com o ok do Thiago, um coordenador para o app com `make down` e move as issues para Done com comentário curto. Rode `session-handoff` e ponha `status: "stopped"`. A próxima onda recomeça no documento dela, com o Thiago.

## Arquivos de acompanhamento

Em `SPEC_ROOT/specs/`:

- **`cor-NN-<slug>/findings.md`:** o coordenador registra cada achado de QA, code review ou CI.

  | # | Origem | Gravidade | Achado | Responsável | Situação |
  |---|---|---|---|---|---|
  | 1 | qa | alta | `GET /groups/:id` devolve 403 para outro grupo; esperado 404 | dev-back | aberto |

  Gravidade: alta, média ou baixa. Situação: aberto, corrigido (com commit), adiado (com a COR criada), no fim da onda ou aceito (com o motivo).
- **`wave-N-<nome>/delivery.md`:** por issue, o que entrou, a PR, as decisões técnicas, os limites conhecidos e os passos da V2. Atualizado a cada merge.

## Achados

- **Bloqueia o merge:** achado alto ou médio. Em **área sensível**, qualquer achado: login e sessão, permissão, dados pessoais, migração, placar e ELO.
- **Não bloqueia:** achado baixo fora de área sensível. Vai para o `findings.md` como `no fim da onda`, e o dev não para por ele.
- A gravidade é de quem achou. Na dúvida entre duas, vale a maior; o coordenador não a rebaixa para liberar o merge.
- **Uma rodada completa** de QA e de code review por issue. Depois da correção, a conferência olha só os achados corrigidos e o que os commits da correção tocam. Em área sensível, ela se repete até não sobrar achado aberto.

## Teste vermelho na `main`

Teste que falha na branch e também na `origin/main`, conferido uma vez, não é falha da issue e não conta para as três:

- a issue segue, e a correção do teste vai em PR própria, pelo fluxo normal, sem esperar o Thiago;
- se ele deixar o CI vermelho, a correção entra primeiro e a issue faz rebase. Com falha intermitente, repita só o job que falhou;
- não pule, apague nem aumente o prazo do teste, e não faça merge com CI vermelho.

## Regra nova no meio da onda

- **Impede um critério de aceite ou quebra o que está sendo entregue:** pare a issue e leve a pergunta ao Thiago.
- **Qualquer outra:** vira issue no Linear, com a pergunta e a recomendação, fora da onda. O comportamento atual entra nos limites conhecidos do `delivery.md`.

Junte as perguntas ao Thiago numa mensagem por passo, salvo a que deixa tudo parado.

## Merge automático

O documento aprovado autoriza push, PR e squash merge das PRs da onda. Merge só com tudo isto:

- CI verde no último commit da PR, depois do rebase na `origin/main`;
- QA aprovado, com as correções conferidas; rebase com conflito ou migração regerada pede gate local e conferência do QA no que mudou;
- code review feito, com as correções conferidas;
- `findings.md` sem achado que bloqueia em aberto (seção "Achados") e critérios de aceite comprovados.

`gh pr merge --squash --delete-branch`. O `--force-with-lease` só na branch da própria issue, avisando no relatório. Permissão negada não se contorna: pare e relate.

**Linear:** In Progress ao começar, **In Review** depois do merge, **Done** só depois da V2 da onda.

**Migrações:** se as duas faixas criam migração, na segunda a entrar o `dev-back` apaga a dela, faz rebase e gera de novo com o `drizzle-kit`. Migração já mergeada nunca é editada.

## Worktrees

- A sessão principal não escreve no repo durante a onda, então **não entra em worktree**: fica em `/home/thiago/dev/meujogo` e não usa `EnterWorktree`. Entrar isola também os subagentes, inclusive os que estão em curso, e tira deles o git e o shell fora daquela pasta.
- O coordenador cria a worktree de cada dev com `git worktree add`, em `/home/thiago/dev/meujogo-wt/<branch>`, e a remove depois do merge.
- O `.tool-versions` não é versionado. Em worktree ou clone, `export ASDF_NODEJS_VERSION=24.14.0` (a versão do CI) antes de qualquer `corepack pnpm`.
- Nenhum subagente da onda usa `EnterWorktree` nem é aberto com `isolation: "worktree"`.

## Travas

- No máximo dois devs ao mesmo tempo, cada um na sua worktree. Quem mexe no mesmo `package.json` ou no `pnpm-lock.yaml` vai em sequência.
- Um `qa` por vez, com banco próprio: as portas e o Postgres local são os mesmos para todos. O `make down` para também o Postgres; antes de abrir o `qa`, com o app parado, suba só o banco e o Mailpit com `docker compose up -d` no checkout principal.
- Uma sessão principal por vez, pelo `wave-run.json`.
- Nenhuma issue começa antes da aprovação da onda.
- A spec só muda por decisão do Thiago.
- Dado pessoal (seed, backup, fotos) nunca sai do hub; segredo do `.env` não se lê nem se mostra.

## Quando parar e chamar o Thiago

- Falta regra de produto para cumprir um critério de aceite, ou spec, issue e código se contradizem.
- A mudança contraria o documento de onda aprovado.
- O gate, o CI ou o QA falhou 3 vezes na mesma issue, por causa da própria branch.
- Falta segredo, conta externa ou permissão.

Só a issue afetada e as que dependem dela param; o resto da onda segue. Pare tudo com `status: "stopped"` quando nada mais puder andar ou quando duas sessões seguidas terminarem sem concluir um passo.

## Handoff aos 30%

O hook avisa quando o contexto da sessão principal chega ao `limit_pct`. A partir do aviso:

1. Não abra passo novo.
2. Espere o coordenador em curso terminar e registre o resultado do passo.
3. Rode a skill `session-handoff`, seção "Disparo autônomo": ela libera o `wave-run.json`, abre a sucessora em segundo plano e a mostra numa aba do herdr. Sem herdr, a troca acontece do mesmo jeito.
4. Encerre. Não faça mais nada na onda.
