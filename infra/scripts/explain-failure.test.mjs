import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, test } from "node:test"

const SCRIPT = join(import.meta.dirname, "explain-failure.sh")

let bin

beforeEach(() => {
  bin = mkdtempSync(join(tmpdir(), "explain-failure-"))
})

afterEach(() => rmSync(bin, { recursive: true, force: true }))

function explain(services, lastLog = "") {
  const rows = services.map(([service, status]) => `${service}\t${status}`)
  const file = join(bin, "docker")
  writeFileSync(
    file,
    `#!/bin/sh\ncase "$1" in\nps) printf '%s\\n' '${rows.join("' '")}' ;;\nlogs) echo '${lastLog}' >&2 ;;\nesac\n`
  )
  chmodSync(file, 0o755)
  return spawnSync("sh", [SCRIPT], {
    env: {
      PATH: `${bin}:${process.env.PATH}`,
      API_ENV_FILE: "/work/.env",
    },
    encoding: "utf8",
  }).stderr
}

test("names the service that stopped and the one that never got ready", () => {
  const output = explain([
    ["db", "Up 2 minutes (healthy)"],
    ["prepare", "Exited (1) 2 seconds ago"],
    ["web", "Up 2 minutes (unhealthy)"],
    ["api", "Created"],
  ])

  assert.match(output, /O serviço prepare parou.*\n.*make logs SERVICE=prepare/)
  assert.match(
    output,
    /O serviço web não ficou pronto.*\n.*make logs SERVICE=web/
  )
  assert.doesNotMatch(output, /serviço (db|api)/)
})

test("a service that ended well, or was told to stop, is not a failure", () => {
  const output = explain([
    ["prepare", "Exited (0) 2 seconds ago"],
    ["packages", "Exited (143) 2 minutes ago"],
  ])

  assert.doesNotMatch(output, /O serviço/)
  assert.match(output, /mensagem do Docker acima/)
})

test("an invalid configuration says which variable and which file to fix", () => {
  const output = explain(
    [["api", "Exited (78) 1 second ago"]],
    "Valor faltando ou inválido: BETTER_AUTH_SECRET"
  )

  assert.match(output, /Valor faltando ou inválido: BETTER_AUTH_SECRET/)
  assert.match(output, /Corrija em \/work\/\.env e rode o comando de novo/)
  assert.match(output, /openssl rand -base64 32/)
  assert.doesNotMatch(output, /O serviço api/)
})

test("a service that was still starting is not blamed when another one failed", () => {
  const starting = ["web", "Up 3 seconds (health: starting)"]

  for (const culprit of [
    ["prepare", "Exited (1) 1 second ago"],
    ["packages", "Up 2 minutes (unhealthy)"],
    ["api", "Exited (78) 1 second ago"],
  ]) {
    assert.doesNotMatch(explain([starting, culprit]), /serviço web/)
  }
})

test("a service that was still starting is named when no other failed", () => {
  const output = explain([
    ["db", "Up 3 minutes (healthy)"],
    ["web", "Up 3 minutes (health: starting)"],
  ])

  assert.match(output, /O serviço web não ficou pronto/)
})
