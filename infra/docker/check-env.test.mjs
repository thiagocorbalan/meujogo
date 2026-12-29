import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { test } from "node:test"

const SCRIPT = join(import.meta.dirname, "check-env.mjs")

const VALID = {
  DATABASE_URL: "postgres://user:password@db:5432/name",
  BETTER_AUTH_SECRET: "a".repeat(32),
  BETTER_AUTH_URL: "http://api.meujogo.localhost",
  WEB_ORIGIN: "http://meujogo.localhost",
}

function checkEnv(env) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT], {
    env: { ...VALID, ...env },
    encoding: "utf8",
  })
  return { status, output: stdout + stderr }
}

test("a valid environment passes without a word", () => {
  assert.deepEqual(checkEnv({}), { status: 0, output: "" })
})

test("an invalid environment names each variable, never a value", () => {
  const { status, output } = checkEnv({
    BETTER_AUTH_SECRET: "short-secret",
    ADMIN_ACCESS_WINDOW_SECONDS: "5000",
  })

  assert.equal(status, 78)
  assert.equal(
    output,
    "Valor faltando ou inválido: BETTER_AUTH_SECRET, ADMIN_ACCESS_WINDOW_SECONDS\n"
  )
})

test("an empty secret is reported", () => {
  const { status, output } = checkEnv({ BETTER_AUTH_SECRET: "" })

  assert.equal(status, 78)
  assert.match(output, /BETTER_AUTH_SECRET/)
})
