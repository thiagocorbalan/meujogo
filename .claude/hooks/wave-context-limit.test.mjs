import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, test } from "node:test"

const HOOK = join(import.meta.dirname, "wave-context-limit.mjs")

let specRoot, session

const contextFile = () => `/tmp/claude-ctx-${session}.json`
const noticeFile = () => `/tmp/claude-wave-notice-${session}.json`
const runFile = () => join(specRoot, "wave-run.json")

function writeContext(usedPct) {
  writeFileSync(contextFile(), JSON.stringify({ session_id: session, used_pct: usedPct }))
}

function writeRun(overrides = {}) {
  const run = {
    wave: 1,
    step: 2,
    status: "running",
    owner_session: session,
    limit_pct: 30,
    sessions_without_progress: 0,
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  }
  writeFileSync(runFile(), JSON.stringify(run))
}

function runRaw(input) {
  const result = spawnSync(process.execPath, [HOOK], {
    input,
    cwd: tmpdir(),
    encoding: "utf8",
    env: { ...process.env, MEUJOGO_SPEC_ROOT: specRoot },
  })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stderr, "")
  return result.stdout === "" ? null : JSON.parse(result.stdout)
}

const run = (event, extra = {}) => runRaw(JSON.stringify({ session_id: session, hook_event_name: event, ...extra }))
const contextOf = (output) => output?.hookSpecificOutput?.additionalContext ?? ""

beforeEach(() => {
  session = randomUUID()
  specRoot = mkdtempSync(join(tmpdir(), "wave-hook-"))
})

afterEach(() => {
  for (const path of [specRoot, contextFile(), noticeFile()]) rmSync(path, { recursive: true, force: true })
})

test("announces the handoff after a tool call at the limit", () => {
  writeRun()
  writeContext(30)
  const output = run("PostToolUse", { tool_name: "Read" })
  assert.equal(output.hookSpecificOutput.hookEventName, "PostToolUse")
  assert.match(contextOf(output), /session-handoff/)
  assert.match(contextOf(output), /onda 1, passo 2/)
})

test("continues the turn at the limit on Stop", () => {
  writeRun()
  writeContext(45)
  const output = run("Stop", { stop_hook_active: false, background_tasks: [] })
  assert.equal(output.hookSpecificOutput.hookEventName, "Stop")
  assert.match(contextOf(output), /session-handoff/)
})

test("stays silent below the limit", () => {
  writeRun()
  writeContext(29.9)
  assert.equal(run("PostToolUse"), null)
  assert.equal(run("Stop", { stop_hook_active: false }), null)
})

test("uses the limit from the run file", () => {
  writeRun({ limit_pct: 5 })
  writeContext(6)
  assert.notEqual(run("PostToolUse"), null)
})

test("lets the turn end when Stop is already continuing", () => {
  writeRun()
  writeContext(90)
  assert.equal(run("Stop", { stop_hook_active: true }), null)
})

test("lets the session wait for a subagent still in flight", () => {
  writeRun()
  writeContext(90)
  const tasks = [{ id: "1", type: "subagent", status: "running", agent_type: "wave-coordinator" }]
  assert.equal(run("Stop", { stop_hook_active: false, background_tasks: tasks }), null)
})

test("a background shell does not hold the handoff", () => {
  writeRun()
  writeContext(90)
  const tasks = [{ id: "1", type: "shell", status: "running", command: "pnpm dev" }]
  assert.notEqual(run("Stop", { stop_hook_active: false, background_tasks: tasks }), null)
})

test("repeats after tool calls only when the context grows by five points", () => {
  writeRun()
  writeContext(30)
  assert.notEqual(run("PostToolUse"), null)
  writeContext(34)
  assert.equal(run("PostToolUse"), null)
  writeContext(35)
  assert.notEqual(run("PostToolUse"), null)
})

test("ignores a session that does not own the run", () => {
  writeRun({ owner_session: randomUUID() })
  writeContext(90)
  assert.equal(run("PostToolUse"), null)
  writeRun({ owner_session: null })
  assert.equal(run("Stop"), null)
})

test("ignores tool calls made by subagents", () => {
  writeRun()
  writeContext(90)
  assert.equal(run("PostToolUse", { agent_id: "a1", agent_type: "dev-back" }), null)
})

for (const status of ["waiting_approval", "waiting_v2", "released", "stopped"]) {
  test(`ignores a run in ${status}`, () => {
    writeRun({ status })
    writeContext(90)
    assert.equal(run("PostToolUse"), null)
    assert.equal(run("Stop"), null)
  })
}

test("ignores other events", () => {
  writeRun()
  writeContext(90)
  assert.equal(run("SubagentStop"), null)
})

test("stays silent when a file is missing or broken", () => {
  assert.equal(run("PostToolUse"), null)
  writeRun()
  assert.equal(run("Stop"), null)
  writeFileSync(contextFile(), "{")
  assert.equal(run("Stop"), null)
  writeContext("90")
  assert.equal(run("Stop"), null)
  writeContext(90)
  writeFileSync(runFile(), "null")
  assert.equal(run("Stop"), null)
})

test("stays silent on invalid input", () => {
  assert.equal(runRaw(""), null)
  assert.equal(runRaw("null"), null)
  assert.equal(run("Stop", { session_id: "../../etc/passwd" }), null)
})
