---
name: meujogo-workflow
description: Use when planning or delivering Meu Jogo v2 work end to end — a new feature or rule from Thiago, a Linear wave (MJ · NN), or a set of COR issues in ~/dev/meujogo (pnpm + Turbo monorepo; Next web, NestJS + Drizzle API, engines). Covers taking the work into the hub spec and Linear, the plan, dev and QA subagents in worktrees, running locally, the test list for Thiago, PRs, merge and closing. Triggers on "vamos planejar X", "tenho uma feature nova", "toca a onda MJ · 02", "sobe o app local", "pode mergear". For a single ready issue, the per-issue recipe is the executar-issue skill; to run an approved wave with subagents only, use executar-onda.
---

# Meu Jogo workflow (request → spec → Linear → merged PR)

The user is Thiago, solo founder. He tests every delivery on screen before it merges (V2), approves
the plan of Urgent or V1-flagged issues, and decides each step that leaves the machine: push, PR and
merge. There is no deploy yet: infra (COR-7/8/9/21) comes after the product.

**Inside a wave** (`executar-onda` skill, wave document approved on the dashboard) three things change:
the approval of the wave document is the V1 of every issue in it, PRs merge automatically once CI, QA
and code review are green, and there is one V2 per wave, after the last merge. Issues stay in In
Review until that V2. Outside a wave, everything below holds as written.

Read first, and follow them over this file when they disagree:
- `CLAUDE.md` of the repo (monorepo, UI rules, stack).
- `doc/meujogo/tecnico/workflow-de-execucao.md`: Definition of Ready (nine sections), DoD, agent
  rules, subagent roles, official lib docs (§5), manual test scripts R1–R6 (§6), issue template (§7),
  wave order (§8).
- `doc/meujogo/tecnico/arquitetura-v2.md`: where each thing lives and the code conventions.
- `doc/meujogo/specs/especificacao-v2.md`: the canonical rules (RN), formulas (CALC) and use cases (UC).

## Ground rules
- **One repo:** `thiagocorbalan/meujogo`, default branch `main`. `doc/` is a symlink to the hub
  (`~/Documents/Clientes/MeuJogo/docs`), outside git. `~/dev/meujogo-prototype` (branch
  `prototype-final`) is reference only: never evolve it.
- **Linear:** only the `mcp__linear-meujogo__*` tools, workspace "Corbalan's Dev", team `COR`,
  projects "MJ · NN". Never the `linear` MCP (another company). Labels go by id: names with "›" fail.
- **Branch names:** the issue's `gitBranchName` from Linear (`contatotwebdesigner/cor-NN-<slug>`),
  from an up-to-date `origin/main`. Work spanning several issues still gets one branch per issue.
- **Git:** integrate with `git rebase`, never `git merge`. Warn before `git push --force-with-lease`.
  Never bare `git stash`, never `--no-verify`, never push to `main`. Stacked PRs only with his OK.
- **Language:** all code in English (files, folders, routes, identifiers, enum values, table and
  column names, error `code`s); only text the user reads is pt-BR. The spec's enum values follow the
  same rule.
- **Code comments:** only a non-obvious "why". No issue, RN, spec, date, history or evidence; those
  go in the PR body.
- **Diagrams** in mermaid, in any doc.
- **The spec rules.** No invented rule. A gap or conflict between spec, issue and code: stop and ask.
  The spec only changes with his decision.
- **Data layer:** schema in `apps/api/src/db/schema/*.ts` (one file per aggregate), migrations from
  `drizzle-kit` in `apps/api/drizzle/`, committed and never edited after applied. Every domain table
  has `group_id NOT NULL` with a real FK; nothing with history is deleted (inactivate, `voided_at`).
  Authorization is checked in the API by group role before any read or write (RN-001, RN-002).
- **API layers:** every domain in `apps/api` follows `apps/api/AGENTS.md` (domain, application
  with ports, infrastructure adapters, presentation). Point dev briefs at it.
- **Rules live in `packages/engines`** as pure functions (no framework, DB or clock; randomness and
  time come in as parameters). Contracts (Zod) in `packages/shared`. A new component is born in
  `packages/ui` and shows in the styleguide before a screen uses it.
- **Tests:** unit only (Vitest + Testing Library). Engines get a test per RN/CALC with the number in
  the test name; API services with a fake repository; guards with every refused case; components
  with Testing Library.
- **Personal data:** the Base44 backup, the 2026 seed, the attributes CSV and the champion photos
  hold real names and photos (one of a child). They stay in the hub; never in git, a PR, a log or an
  external service. The backup is static: never modify it.
- **Commits and PR bodies** end with the attribution lines given in the system prompt.

## 1. Take the work
- **A new feature or rule** from Thiago goes into the hub before any code:
  1. Compare it with the spec (which RN/UC/CALC it touches or conflicts with) and show him.
  2. Ask the decisions that are his in one round, with a recommendation for each.
  3. Write it into `especificacao-v2.md` (new RN/UC/CALC numbers continue the sequence; touched UCs
     get updated; a row in §9 "Pendências resolvidas"; `[futuro]` items in §8) and record the why in
     `doc/meujogo/specs/features-temporada-2027.md`. Bump `atualizado`, update `doc/README.md`
     (counts and rows), follow `doc/CONVENCOES.md`.
- **Then Linear.** Map the work to its MJ · NN project. Create the issues of the current wave with
  the nine DoR sections (template in workflow §7), the blocking relations and labels (`meujogo` +
  one `Área ›`). Later waves stay as the proposed breakdown in the project description, updated.
- **An existing issue:** read it with relations, check the DoR and the blockers before anything.
- Read what the code already has (`git log origin/main`), and look in the prototype for an earlier
  version of the same engine or rule before designing a new one.

## 2. Plan
- Plan mode, written in **pt-BR**. He reviews it in plannotator and annotates.
- Show schema changes (tables, columns, enums, indexes, FKs) and the API contracts (route, guard and
  minimum role, Zod input, response, error codes) before any code.
- Ask only the decisions that are his (scope, product behavior, deferrals). Record the answers in
  the plan and, when they change a rule, in the spec.
- The plan names: the issues and their order, one PR per issue, the subagents, the QA pass and the
  test list. Issues marked V1 or Urgent: the plan also goes as a comment on the issue, and nothing is
  built before his OK.

## 3. Build
- Close the contract first (Zod schemas in `shared`, engine signatures, Drizzle schema), so web and
  API build against the same thing.
- **At most 2 dev subagents at a time** (dev back: `apps/api`, `shared`, `engines`; dev front:
  `apps/web`, `ui`), each in its own worktree from `origin/main` at
  `/home/thiago/dev/meujogo-wt/<branch>`, with the brief in a file in the scratch folder: acceptance
  criteria, hub sources, official lib pages (workflow §5), allowed files, the gate, and "no push,
  no PR, no Linear". Skills per role are in workflow §4.1. They commit locally, one commit per item.
  Two subagents never touch the same `package.json` or `pnpm-lock.yaml` at the same time. Subagents
  don't run `pnpm dev`.
- TDD: failing test, minimal code, refactor.
- Each dev subagent leaves the local gate green: lint, typecheck and the affected tests, with the
  command in its agent file. CI runs the full suite and the build. In a worktree or clone, `export
  ASDF_NODEJS_VERSION=24.14.0` first: `.tool-versions` isn't versioned.
- Review the branches yourself against the acceptance criteria before QA.

## 4. QA
- A QA subagent runs alone: reads the diff and, in a clean clone, runs what it can of the
  issue's manual test (start the API and call the route, start the web and open the page) and hunts
  edge cases without a test. Every new or changed route gets checked for the group-role guard, the
  404 for another group's resource, and Zod input.
- Changes that touch auth, sessions, invites, uploads or roles also get the `owasp-security` and
  `better-auth-security-best-practices` checklists for the touched area.
- Then run the `code-review` skill against `main`.
- QA doesn't fix. Findings go back to the dev subagents; the next
  round checks only what was fixed. Inside a wave, "Achados" in `executar-onda` says what blocks.

## 5. Run locally and test list
Bring the branch under test up yourself, then give Thiago the test list. V2 is local until there is
a preview.

```bash
cd /home/thiago/dev/meujogo-wt/<branch>
make up API_ENV_FILE=/home/thiago/dev/meujogo/apps/api/.env   # the .env exists only in the main checkout
corepack pnpm install && corepack pnpm --filter @meujogo/styleguide dev   # when the delivery touches packages/ui
```

- `make up` runs the whole app in Docker, installs the dependencies and applies the migrations: app on
  http://meujogo.localhost, API on http://api.meujogo.localhost. Google login and a phone on a cable
  need `make up-localhost` (http://localhost:8080), with the same `API_ENV_FILE` in a worktree.
- When something is wrong: `make ps`, then `timeout 10 make logs SERVICE=api` (it follows the log and
  never exits by itself).
- QA needs only the database: with the app down, `docker compose up -d` starts Postgres and Mailpit.
- Every checkout shares the same containers and volumes, so one checkout is up at a time and the last
  `make up` wins. A migration from an unmerged branch stays in the shared database.
- The volumes `meujogo_*` hold Thiago's test data: never delete or reset them without his word. Loading
  the 2026 history (COR-46) puts real people's data there; keep it local.
- Nobody opens the `.env`. If `make up` is denied, Thiago runs it.
- Emails, login codes included, land in Mailpit: http://mail.meujogo.localhost, or
  http://localhost:8025 with `make up-localhost`.
- **The list is an Artifact he validates on.** A page per delivery with each test as a card: where
  (URL, role, account), what to do, expected, and a status (OK / Falhou / Não testei) plus a comment
  that persist in the artifact's `db`. Call `describe_capabilities` of the artifacts server before
  building it, and keep it private. He marks the results there; read them back with the `db` tools
  and fix from them. Retests update the same page (a new version, same URL).
- Base the list on the issue's "Verificação manual" and the R1–R6 scripts, and check every step in
  the code (exact labels, role needed, prerequisites such as a group, a player or an open season),
  never from the brief.

## 6. PRs
- **One PR per issue**, commits per item, body in pt-BR: what it delivers, `Closes [COR-NN](<Linear
  url>)`, hub sources used, decisions worth a look, what is out, what the tests cover, and the manual
  test copied from the issue. Use the `pr` skill. Open it yourself.
- On the issue: tick the acceptance criteria and automated tests that CI and QA proved (the
  manual test is his and stays unticked), move it to In Review and comment the PR link.
- Remove the worktree as soon as the PR is pushed, unless the app is running from it: the containers
  mount that folder, so wait for his test and `make down` first. A later change gets a new worktree. Inside a wave,
  remove it only after the merge.

## 7. Merge (only when he says so)
- Inside a wave the approved document is his word: merge when every condition of "Merge automático" in
  `executar-onda` holds, and leave the issue in In Review.
- If `main` moved, rebase, resolve, rerun the local gate, wait for CI, warn, `--force-with-lease`.
- `gh pr merge --squash --delete-branch`.
- No deploy step until the infra issues land. When they do, deploy is its own step and only on his
  word, like the merge.

## 8. Close
- Issue to Done with a short comment of what went in (inside a wave, only after the wave's V2). Update the MJ · NN project description when
  the wave's breakdown changes.
- If the delivery changed a rule, contract or convention, update the hub doc (spec, arquitetura,
  mapa de telas) with `atualizado` bumped.
- Update the local memory with the delivery and decisions, and the front's handoff
  (`session-handoff` skill) if the work continues.
- Stop the app with `make down` when he asks. A plain `docker compose down` leaves part of it running.
