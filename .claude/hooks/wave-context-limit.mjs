import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const SPEC_ROOT =
  process.env.MEUJOGO_SPEC_ROOT || "/home/thiago/Documents/Clientes/MeuJogo/spec-workflow/.spec-workflow"
const DEFAULT_LIMIT_PCT = 30
const REPEAT_EVERY_PCT = 5
const AGENT_TASK_TYPES = new Set(["subagent", "teammate", "workflow"])

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"))
  } catch {
    return null
  }
}

function alreadyNotified(sessionId, usedPct) {
  const path = `/tmp/claude-wave-notice-${sessionId}.json`
  const last = readJson(path)?.used_pct
  if (typeof last === "number" && usedPct >= last && usedPct < last + REPEAT_EVERY_PCT) return true
  try {
    writeFileSync(path, JSON.stringify({ used_pct: usedPct }))
  } catch {
    // Without the marker the notice only repeats more often.
  }
  return false
}

function notice(run, usedPct, limitPct) {
  return [
    `O contexto desta sessão está em ${usedPct}%, e o limite da execução em ondas é ${limitPct}% (onda ${run.wave}, passo ${run.step}).`,
    "Pela skill executar-onda, a partir daqui esta sessão não abre passo novo:",
    "espera o wave-coordinator em curso terminar, roda a skill session-handoff no modo autônomo e abre a sessão sucessora.",
  ].join(" ")
}

function main() {
  const input = JSON.parse(readFileSync(0, "utf8"))
  const { session_id: sessionId, hook_event_name: event } = input
  if (input.agent_id) return
  if (event !== "PostToolUse" && event !== "Stop") return
  if (typeof sessionId !== "string" || !/^[\w-]+$/.test(sessionId)) return
  if (event === "Stop" && input.stop_hook_active) return

  const run = readJson(join(SPEC_ROOT, "wave-run.json"))
  if (run?.status !== "running" || run.owner_session !== sessionId) return

  const usedPct = readJson(`/tmp/claude-ctx-${sessionId}.json`)?.used_pct
  const limitPct = typeof run.limit_pct === "number" ? run.limit_pct : DEFAULT_LIMIT_PCT
  if (typeof usedPct !== "number" || usedPct < limitPct) return

  // A finished subagent wakes the session, so ending the turn here is how it waits.
  if (event === "Stop" && input.background_tasks?.some((task) => AGENT_TASK_TYPES.has(task.type))) return
  if (event === "PostToolUse" && alreadyNotified(sessionId, usedPct)) return

  const additionalContext = notice(run, usedPct, limitPct)
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext } }))
}

try {
  main()
} catch {
  // A broken input must never interrupt the session.
}
