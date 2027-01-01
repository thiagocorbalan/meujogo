import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { test } from "node:test"

const ROOT = join(import.meta.dirname, "../..")
const OFFLINE_FILE = "-f infra/compose.offline.yml"

/** The commands that `make` would run. */
function planned(args, env = {}) {
  const { stdout, status } = spawnSync("make", ["--dry-run", ...args], {
    cwd: ROOT,
    encoding: "utf8",
    env: { PATH: process.env.PATH, ...env },
  })
  assert.equal(status, 0)
  return stdout
}

for (const mode of ["up", "up-localhost"]) {
  test(`${mode} runs the build of production with OFFLINE_SHELL=on`, () => {
    const commands = planned([mode, "OFFLINE_SHELL=on"])

    assert.match(commands, new RegExp(`${OFFLINE_FILE} up -d --wait`))
  })

  test(`${mode} runs as always without it, whatever is left in the shell`, () => {
    for (const commands of [
      planned([mode]),
      planned([mode, "OFFLINE_SHELL=off"]),
      planned([mode], { OFFLINE_SHELL: "on" }),
    ]) {
      assert.match(commands, /up -d --wait/)
      assert.doesNotMatch(commands, /compose\.offline/)
    }
  })
}
