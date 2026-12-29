import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { test } from "node:test"

const FILTER = join(import.meta.dirname, "redact.sed")

function redact(line) {
  return spawnSync("sed", ["-f", FILTER], { input: line, encoding: "utf8" })
    .stdout
}

test("an upstream error keeps the reason and the upstream, not the address", () => {
  assert.equal(
    redact(
      '2026/12/29 14:00:18 [error] 22#22: *9 connect() failed (111: Connection refused) while connecting to upstream, client: 172.21.0.1, server: localhost, request: "GET /api/auth/callback/google?code=SECRET&state=SECRET HTTP/1.1", upstream: "http://172.21.0.5:5000/api/auth/callback/google?code=SECRET", host: "localhost:5000", referrer: "http://localhost:8080/invite/SECRET"\n'
    ),
    '2026/12/29 14:00:18 [error] 22#22: *9 connect() failed (111: Connection refused) while connecting to upstream, client: 172.21.0.1, server: localhost, upstream: "http://172.21.0.5:5000"\n'
  )
})

test("an error before the upstream drops the request too", () => {
  assert.equal(
    redact(
      '[error] 22#22: *9 web could not be resolved (3: Host not found), client: 172.21.0.1, server: localhost, request: "GET /invite/SECRET HTTP/1.1", host: "localhost:8080"\n'
    ),
    "[error] 22#22: *9 web could not be resolved (3: Host not found), client: 172.21.0.1, server: localhost\n"
  )
})

test("a line without a request stays as it is", () => {
  const line =
    '2026/12/29 14:00:18 [emerg] 1#1: unknown directive "x" in /etc/nginx/conf.d/default.conf:3\n'
  assert.equal(redact(line), line)
})
