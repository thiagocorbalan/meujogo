import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { networkInterfaces, tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, test } from "node:test"

const SCRIPT = join(import.meta.dirname, "check-ports.sh")

let bin, servers

beforeEach(() => {
  bin = mkdtempSync(join(tmpdir(), "check-ports-"))
  servers = []
  fakeDocker([])
})

afterEach(async () => {
  await Promise.all(
    servers.map((server) => new Promise((done) => server.close(done)))
  )
  rmSync(bin, { recursive: true, force: true })
})

function fakeCommand(name, body) {
  const file = join(bin, name)
  writeFileSync(file, `#!/bin/sh\n${body}\n`)
  chmodSync(file, 0o755)
}

/** Answers `docker ps --filter publish=PORT` with the containers that hold that port. */
function fakeDocker(containers) {
  const cases = containers.map(
    ({ port, name, project = "", service = "" }) =>
      `*publish=${port}" "*) printf '%s\\t%s\\t%s\\n' '${name}' '${project}' '${service}' ;;`
  )
  fakeCommand("docker", `case "$* " in\n${cases.join("\n")}\nesac`)
}

async function listen(port = 0, host = "127.0.0.1") {
  const server = createServer()
  servers.push(server)
  await new Promise((ready, fail) =>
    server.once("error", fail).listen(port, host, ready)
  )
  return server.address().port
}

async function freePort() {
  const server = createServer()
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready))
  const { port } = server.address()
  await new Promise((done) => server.close(done))
  return port
}

/** Async on purpose: the listeners of the test live in this process. */
function check(ports, { target = "up", env = {} } = {}) {
  const child = spawn("sh", [SCRIPT, target, ...Object.keys(ports)], {
    env: { PATH: `${bin}:${process.env.PATH}`, ...ports, ...env },
  })
  let output = ""
  child.stdout.on("data", (chunk) => (output += chunk))
  child.stderr.on("data", (chunk) => (output += chunk))
  return new Promise((done) =>
    child.on("close", (status) => done({ status, output }))
  )
}

function suggestedPort(output, name) {
  return Number(output.match(new RegExp(`${name}=(\\d+)`))?.[1])
}

test("free ports pass without a word", async () => {
  assert.deepEqual(
    await check({ HTTP_PORT: await freePort(), DB_PORT: await freePort() }),
    { status: 0, output: "" }
  )
})

test("a port held by a container of another project names it and gives both ways out", async () => {
  const port = await freePort()
  fakeDocker([{ port, name: "shoba-nginx-1", project: "shoba" }])

  const { status, output } = await check({ HTTP_PORT: port })

  assert.equal(status, 1)
  assert.match(
    output,
    new RegExp(`porta ${port} já está em uso pelo container shoba-nginx-1`)
  )
  assert.match(output, /docker stop shoba-nginx-1/)
  assert.match(output, /make up HTTP_PORT=\d+/)
  assert.notEqual(suggestedPort(output, "HTTP_PORT"), port)
})

for (const [variable, service] of [
  ["HTTP_PORT", "nginx"],
  ["WEB_PORT", "nginx"],
  ["API_PORT", "nginx"],
  ["DB_PORT", "db"],
  ["MAILPIT_SMTP_PORT", "mailpit"],
  ["MAILPIT_UI_PORT", "mailpit"],
]) {
  test(`${variable} held by the ${service} of this project passes, even with the listener there`, async () => {
    const port = await listen()
    fakeDocker([
      { port, name: `meujogo-${service}-1`, project: "meujogo", service },
    ])

    assert.deepEqual(await check({ [variable]: port }), {
      status: 0,
      output: "",
    })
  })
}

test("a port held by another service of this project is busy", async () => {
  const port = await listen()
  fakeDocker([
    { port, name: "meujogo-db-1", project: "meujogo", service: "db" },
  ])

  const { status, output } = await check({ HTTP_PORT: port })

  assert.equal(status, 1)
  assert.match(output, /em uso pelo container meujogo-db-1/)
})

test("COMPOSE_PROJECT_NAME says which project is this one", async () => {
  const port = await listen()
  fakeDocker([
    { port, name: "meujogo-db-1", project: "meujogo", service: "db" },
  ])

  const { status, output } = await check(
    { DB_PORT: port },
    { env: { COMPOSE_PROJECT_NAME: "other" } }
  )

  assert.equal(status, 1)
  assert.match(output, /meujogo-db-1/)
})

const hasIpv6 = Object.values(networkInterfaces()).some((addresses) =>
  addresses.some(({ address }) => address === "::1")
)

for (const host of ["127.0.0.1", "0.0.0.0", "::", "::1"]) {
  test(
    `a port held by a program on ${host} names the program`,
    { skip: host.includes(":") && !hasIpv6 },
    async () => {
      const port = await listen(0, host)

      const { status, output } = await check(
        { WEB_PORT: port },
        { target: "up-localhost" }
      )

      assert.equal(status, 1)
      assert.match(
        output,
        new RegExp(
          `porta ${port} já está em uso pelo programa .+ \\(processo ${process.pid}\\)`
        )
      )
      assert.match(output, new RegExp(`kill ${process.pid}`))
      assert.match(output, /make up-localhost WEB_PORT=\d+/)
    }
  )
}

test("a program that belongs to someone else gets the command that finds it", async () => {
  const port = await freePort()
  fakeCommand(
    "ss",
    `case "$*" in *":${port}"*) echo "LISTEN 0 511 0.0.0.0:${port} 0.0.0.0:*" ;; esac`
  )

  const { status, output } = await check({ HTTP_PORT: port })

  assert.equal(status, 1)
  assert.match(
    output,
    new RegExp(`porta ${port} já está em uso por outro programa`)
  )
  assert.match(output, new RegExp(`sudo ss -ltnp 'sport = :${port}'`))
})

test("two busy ports end in one command that keeps what was typed", async () => {
  const web = await listen()
  const db = await freePort()
  fakeDocker([{ port: db, name: "other-db" }])

  const { output } = await check(
    { WEB_PORT: web, DB_PORT: db, API_PORT: await freePort() },
    {
      env: {
        API_ENV_FILE: "/tmp/x.env",
        OVERRIDES: `API_ENV_FILE=/tmp/x.env WEB_PORT=${web} API_PORT=5001 TOKEN=secret`,
      },
    }
  )

  const command = output.match(/make up .*/)[0]
  assert.match(
    command,
    /^make up API_ENV_FILE=\/tmp\/x\.env API_PORT=5001 WEB_PORT=\d+ DB_PORT=\d+$/
  )
  assert.notEqual(suggestedPort(command, "WEB_PORT"), web)
  assert.notEqual(
    suggestedPort(command, "WEB_PORT"),
    suggestedPort(command, "DB_PORT")
  )
})

test("the suggestion skips a port that is also busy", async () => {
  const port = await listen()
  fakeDocker([{ port: port + 1, name: "neighbour" }])

  const { output } = await check({ WEB_PORT: port })

  assert.ok(suggestedPort(output, "WEB_PORT") > port + 1)
})

test("the suggested command quotes a path with spaces and quotes", async () => {
  const port = await listen()
  const file = "/tmp/my files/it's/.env"

  const { output } = await check(
    { WEB_PORT: port },
    {
      env: {
        API_ENV_FILE: file,
        OVERRIDES: "API_ENV_FILE=/tmp/my\\ files/it's/.env",
      },
    }
  )

  const words = spawnSync(
    "sh",
    [
      "-c",
      `${output.match(/make up (.*)/)[1].replace(/^/, "printf '%s\\n' ")}`,
    ],
    { encoding: "utf8" }
  ).stdout.split("\n")
  assert.equal(words[0], `API_ENV_FILE=${file}`)
  assert.match(words[1], /^WEB_PORT=\d+$/)
})

for (const value of ["abc", "", "0", "080", "65536", "99999999999999999999"]) {
  test(`the value "${value}" is refused`, async () => {
    const { status, output } = await check({ HTTP_PORT: value })

    assert.equal(status, 1)
    assert.match(output, new RegExp(`HTTP_PORT=${value} não é uma porta`))
    assert.match(output, /de 1 a 65535/)
  })
}

test("the first and the last port are accepted", async () => {
  fakeCommand("ss", "")

  assert.equal((await check({ HTTP_PORT: 1, DB_PORT: 65535 })).status, 0)
})

test("the same port in two variables is refused", async () => {
  const port = await freePort()

  const { status, output } = await check({
    HTTP_PORT: port,
    DB_PORT: await freePort(),
    MAILPIT_UI_PORT: port,
  })

  assert.equal(status, 1)
  assert.match(
    output,
    new RegExp(`HTTP_PORT e MAILPIT_UI_PORT estão com a mesma porta, ${port}`)
  )
})

test("the suggestion for the last port is still a port", async () => {
  fakeDocker([{ port: 65535, name: "other" }])

  const { output } = await check({ HTTP_PORT: 65535 })

  assert.ok(suggestedPort(output, "HTTP_PORT") < 65535)
})

test("without Docker running it says so", async () => {
  fakeCommand(
    "docker",
    "echo 'Cannot connect to the Docker daemon' >&2; exit 1"
  )

  const { status, output } = await check({ HTTP_PORT: await freePort() })

  assert.equal(status, 1)
  assert.match(output, /O Docker não respondeu/)
  assert.doesNotMatch(output, /Cannot connect/)
})
