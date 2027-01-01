// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { buildShellWorker } from "./build-worker"
import { sha256, startWorker } from "./testing"

const HTML = "server/app/offline/match.html"
const INLINE = "self.__next_f.push([1,\"[\\\"/_next/static/chunks/named-in-data.js\\\"]\"])"
const PAGE = [
  `<link rel="preload" href="/_next/static/media/a-s.p.1.woff2" as="font"/>`,
  `<link rel="stylesheet" href="/_next/static/chunks/a.css"/>`,
  `<link rel="icon" href="/icon.png?icon.1.png"/>`,
  `<script src="/_next/static/chunks/a.js" async=""></script>`,
  `<script src="/_next/static/chunks/old-browsers.js" noModule=""></script>`,
  `<script>${INLINE}</script>`,
].join("")

const BUILD = {
  "required-server-files.json": JSON.stringify({
    config: { env: { OFFLINE_SHELL: "on", API_ORIGIN: "https://api.example", CSP_STYLE_HASHES: "'sha256-aaa='" } },
  }),
  [HTML]: PAGE,
  "static/media/a-s.p.1.woff2": "font",
  "static/chunks/a.css": "p{}",
  "static/chunks/a.js": `load("static/chunks/on-demand.js")`,
  "static/chunks/named-in-data.js": "1",
  "static/chunks/on-demand.js": `load("static/chunks/a.js")`,
  "static/chunks/old-browsers.js": "0",
  "static/chunks/other-screen.js": "2",
}

const folders: string[] = []
afterEach(() => folders.splice(0).forEach((folder) => rmSync(folder, { recursive: true })))

function workerOf(changes: Record<string, string | null> = {}): string | null {
  const folder = mkdtempSync(join(tmpdir(), "worker-"))
  folders.push(folder)
  for (const [file, text] of Object.entries({ ...BUILD, ...changes })) {
    if (text === null) continue
    mkdirSync(dirname(join(folder, file)), { recursive: true })
    writeFileSync(join(folder, file), text)
  }
  return buildShellWorker(folder)
}

async function requestsOf(source: string | null) {
  const worker = startWorker(source ?? "", {})
  await worker.install().catch(() => {})
  return Object.fromEntries(worker.sent.map(({ url, integrity }) => [new URL(url).pathname + new URL(url).search, integrity]))
}

const integrityOf = (text: string) => `sha256-${sha256(text)}`

describe("with the shell on", () => {
  it("lists the shell and only the files that it uses, with the hash of each", async () => {
    expect(await requestsOf(workerOf())).toEqual({
      "/offline/match": integrityOf(PAGE),
      "/_next/static/media/a-s.p.1.woff2": integrityOf("font"),
      "/_next/static/chunks/a.css": integrityOf("p{}"),
      "/_next/static/chunks/a.js": integrityOf(BUILD["static/chunks/a.js"]),
      "/_next/static/chunks/named-in-data.js": integrityOf("1"),
      "/_next/static/chunks/on-demand.js": integrityOf(BUILD["static/chunks/on-demand.js"]),
    })
  })

  it("asks for each file as the page does when the deployment has an id", async () => {
    const page = PAGE.replaceAll(/\/_next[^"\\]+/g, "$&?dpl=dpl_1")

    expect(Object.keys(await requestsOf(workerOf({ [HTML]: page }))).sort()).toEqual([
      "/_next/static/chunks/a.css?dpl=dpl_1",
      "/_next/static/chunks/a.js?dpl=dpl_1",
      "/_next/static/chunks/named-in-data.js?dpl=dpl_1",
      "/_next/static/chunks/on-demand.js?dpl=dpl_1",
      "/_next/static/media/a-s.p.1.woff2?dpl=dpl_1",
      "/offline/match",
    ])
  })

  it("finds the files wherever Next puts them", async () => {
    const immutable = (text: string) => text.replaceAll("static/chunks/", "static/immutable/chunks/")
    const moved = Object.fromEntries(Object.entries(BUILD).flatMap(([file, text]) => [[file, null], [immutable(file), immutable(text)]]))

    expect(Object.keys(await requestsOf(workerOf(moved))).sort()).toEqual([
      "/_next/static/immutable/chunks/a.css",
      "/_next/static/immutable/chunks/a.js",
      "/_next/static/immutable/chunks/named-in-data.js",
      "/_next/static/immutable/chunks/on-demand.js",
      "/_next/static/media/a-s.p.1.woff2",
      "/offline/match",
    ])
  })

  it("finds the page where Next leaves it when a platform takes part in the build", async () => {
    const source = workerOf({ [HTML]: null, "server/route-cache/APP_PAGE/4ac183/$/offline/match.html": PAGE })

    expect((await requestsOf(source))["/offline/match"]).toBe(integrityOf(PAGE))
  })

  it("serves the shell with a policy that runs only its own scripts", async () => {
    const id = "33333333-3333-4333-8333-333333333333"
    const worker = startWorker(workerOf() ?? "", {})
    worker.caches.open = () => Promise.resolve({ match: () => Promise.resolve(new Response(PAGE)) } as never)
    const shell = await worker.ask(`/g/racha/sessions/${id}/matches/${id}`, { mode: "navigate" })
    const policy = shell?.headers.get("Content-Security-Policy")

    expect(policy).toContain(`script-src 'self' 'sha256-${sha256(INLINE)}';`)
    expect(policy).toContain("style-src 'self' 'sha256-aaa=';")
    expect(policy).toContain("connect-src https://api.example;")
    expect(policy).not.toContain("unsafe-")
    expect(shell?.headers.get("Content-Type")).toBe("text/html; charset=utf-8")
  })

  it("is another worker when any file changes, and the same one when none does", () => {
    const first = workerOf()
    const versionOf = (source: string | null) => /VERSION = "(\w+)"/.exec(source ?? "")?.[1]

    expect(workerOf()).toBe(first)
    expect(versionOf(workerOf({ "static/chunks/a.css": "p{color:red}" }))).not.toBe(versionOf(first))
  })

  it.each([
    [{ "static/chunks/a.css": null }, "/_next/static/chunks/a.css"],
    [{ [HTML]: null }, "The page /offline/match is not in"],
    [{ [HTML]: "<p>nothing</p>" }, "names no script"],
    [{ [HTML]: PAGE.replace("/_next/static/chunks/a.js", "/assets/a.js") }, "/assets/a.js"],
    [{ [HTML]: PAGE.replace("/_next/static/chunks/a.css", "https://cdn.example/_next/static/chunks/a.css") }, "https://cdn.example"],
    [{ [HTML]: PAGE.replace("a.css", "a.wasm"), "static/chunks/a.wasm": "0" }, "a.wasm"],
  ])("stops the build when %j", (changes, reason) => {
    expect(() => workerOf(changes)).toThrow(reason)
  })
})

describe("the switch", () => {
  const settings = (env: object) => ({ "required-server-files.json": JSON.stringify({ config: { env } }) })

  it("off, there is no worker of the shell, whatever the build has", () => {
    expect(workerOf({ ...settings({ OFFLINE_SHELL: "off" }), [HTML]: null })).toBeNull()
  })

  it("stops the build when Next did not say how it was built", () => {
    expect(() => workerOf(settings({}))).toThrow("OFFLINE_SHELL")
    expect(() => workerOf(settings({ OFFLINE_SHELL: "yes" }))).toThrow("OFFLINE_SHELL")
    expect(() => workerOf(settings({ OFFLINE_SHELL: "on", API_ORIGIN: "https://api.example" }))).toThrow("CSP_STYLE_HASHES")
    expect(() => workerOf({ "required-server-files.json": null })).toThrow("required-server-files.json")
  })
})
