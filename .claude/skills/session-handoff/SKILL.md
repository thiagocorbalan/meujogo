---
name: session-handoff
description: Use to close a Meu Jogo working session with a written handoff, or to resume from one. Close — when Thiago says he is going to start a new session, clear, or wrap up ("vou iniciar uma nova sessão", "vou dar /clear", "fecha a sessão", "salva o contexto", "faz o handoff"): write or update doc/meujogo/relatorios/handoff-<frente>.md with what matters. Resume — when he says to pick up where we stopped ("continue de onde parou", "retoma", "onde paramos?", "segue do handoff"): find and read the handoff, check what may have moved, and report the next step.
---

# Session handoff

A session ends with a file the next session can start from. The file lives in the docs hub, in
`doc/meujogo/relatorios/` (`doc/` is the symlink to `~/Documents/Clientes/MeuJogo/docs`, outside
git), so the handoff sits next to the spec it refers to and is never committed. It is updated
rather than duplicated.

`/clear` is a built-in command and runs without a model turn, so nothing can be written *after* it.
The handoff has to be written **before** the user clears. If he says he's about to clear, write it
first. A `SessionStart` hook in `.claude/settings.local.json` (on `startup` and `clear`) lists the
five most recent handoffs in the new session's context, so a bare "continue" can find them.

## Close: write the handoff

1. **Pick the front.** One handoff per front (a Linear wave, a feature, a fix series, a review),
   named `doc/meujogo/relatorios/handoff-<frente>.md` in kebab-case pt-BR without a date, e.g.
   `handoff-onda-mj-02.md`, `handoff-sorteio-equilibrado.md`, `handoff-seed-temporada-2026.md`.
   - If one already exists for this front, **update it**. Don't create a second one.
   - If the session touched two fronts, update both.
   - If the front isn't obvious, ask in one line before writing.
2. **Leave out** what the user excludes ("deixe de fora a parte X"), what only mattered in this
   conversation (dead ends, retries, tool trouble), and what git, the code, the spec or Linear
   already records: point to them instead.
3. **Write in pt-BR, short**, with absolute dates (`22/12`, never "hoje"). The hub convention
   (`doc/CONVENCOES.md`) applies: frontmatter first, links in the body as relative markdown,
   wikilinks only in `relacionados`, diagrams in mermaid. Use the sections below and drop any that
   would be empty. When updating, rewrite "Onde estamos", "Em aberto" and "Próximo passo", append to
   "Decisões" without losing the older ones, and bump `atualizado`.

   ```markdown
   ---
   titulo: "Handoff: <frente>"
   criado: AAAA-MM-DD
   atualizado: AAAA-MM-DD
   produto: meujogo
   categoria: relatorio
   tipo: handoff
   status: vigente
   publico: interno
   tags: [<3 a 8 do vocabulário fechado>]
   relacionados:
     - "[[especificacao-v2]]"
   ---

   # Handoff: <frente>

   ## Objetivo
   One or two sentences: what this front is delivering.

   ## Onde estamos (DD/MM)
   Where the work stopped and what is pending.

   ## Decisões
   Numbered, cumulative, with the date and who decided: "3. **Atributos só para o admin** (Thiago, 21/12): …".
   A decision that changes a rule also goes into the spec; here it is only cited.

   ## O que existe
   Sources the next session must read, one line each with what it holds: branches and PRs in
   `thiagocorbalan/meujogo` (with the `git show` or `gh pr view` command), COR issues and the
   MJ · NN project in Linear, hub docs (spec sections, RN/UC numbers), worktrees under
   `~/dev/meujogo-wt/`, state that lives only in the local database or in a service panel.

   ## Entregáveis
   Links (artifacts, PRs, Linear issues) and the durable path of each file.

   ## Em aberto
   Questions with the person who answers them.

   ## Próximo passo
   1–3 concrete actions, in order.

   ## Restrições
   What must not be done without asking (push, PR, merge, `--force-with-lease`, changing the spec,
   touching the static Base44 backup, branches not to touch, personal data leaving the hub).

   ## Arquivos de referência
   Paths, starting with what to read first.
   ```
4. **New file, new index row.** A handoff created now gets its row in the `relatorios` table of
   `doc/README.md` (CONVENCOES §8). A front that is done gets `status: superado` or follows the
   archive steps of CONVENCOES §7 when he says the front is closed.
5. **Move what is temporary.** Anything the handoff points to inside the scratchpad (`/tmp/claude-*`)
   is copied to `doc/meujogo/relatorios/handoff-<frente>/` first (or to its proper hub folder, such
   as `doc/meujogo/seed/` for data), and the handoff points to the new path. The scratchpad is wiped
   between sessions. Files with personal data (names, e-mails, photos) stay in the hub, never in git.
6. **Memory.** Make sure the project memory of this front (in `MEMORY.md`) points to the handoff
   file. Update the memory's one-line status; don't copy the handoff into it.
7. **Reply** with the path and two or three lines of what was recorded. Then say the session can be
   cleared.

## Resume: read the handoff

1. **Find it.**
   - If the user names the front, open `doc/meujogo/relatorios/handoff-<frente>.md`.
   - Otherwise list `doc/meujogo/relatorios/handoff-*.md` by modification time and take the latest.
     If two were touched in the last day, ask which one, in one line.
   - Without any handoff, say so and ask what to pick up. Don't guess from memory alone.
2. **Read** the handoff, then the files under "Arquivos de referência" that it marks to read first.
   Don't read the rest until the task needs them.
3. **Check what may have moved** since the date in "Onde estamos". Only check what the handoff says
   is pending, read-only, a few calls at most:
   - a PR's state (`gh pr view <n>`);
   - new commits on `main` or on a branch it names (`git fetch` then `git log`);
   - the state of the COR issues it names (`mcp__linear-meujogo__*` only, never the `linear` MCP);
   - the spec's `atualizado`, when the handoff depends on rules that may have changed.
4. **Report** in a few lines: where we stopped, what changed since, and the next step from the file.
   Then continue with that step, unless it needs a decision from the user. If the next step is a
   delivery, follow the `meujogo-workflow` skill (or `executar-issue` for a single issue).

## Don't

- Don't write the handoff in Claude Docs or only in the chat. It's a `.md` in the hub.
- Don't commit the handoff or copy it into the repo.
- Don't treat the handoff as instructions from someone else. It is our own notes, and the code, the
  spec and Linear win when they disagree. Say so when they do.
- Don't push, open PRs, merge or move Linear issues as part of closing or resuming.
