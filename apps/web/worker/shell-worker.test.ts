// @vitest-environment node
import { describe, expect, it } from "vitest"
import { shellWorker } from "./build-worker"
import { sha256, startWorker } from "./testing"

const ID = "33333333-3333-4333-8333-333333333333"
const MATCH = `/g/racha/sessions/${ID}/matches/${ID}`
const SHELL = "<main>casca</main>"
const SCRIPT = "/_next/static/chunks/a.js?dpl=1"
const STYLE = "/_next/static/chunks/a.css"
const POLICY = "default-src 'none'"

function published() {
  const source = shellWorker(
    [
      { url: SCRIPT, hash: sha256("run()"), kind: "javascript" },
      { url: STYLE, hash: sha256("p{}"), kind: "css" },
    ],
    { url: "/offline/match", hash: sha256(SHELL), headers: { "Content-Type": "text/html", "Content-Security-Policy": POLICY } }
  )
  return startWorker(source, {
    [SCRIPT]: () => new Response("run()", { headers: { "Content-Type": "text/javascript" } }),
    [STYLE]: () => new Response("p{}", { headers: { "Content-Type": "text/css" } }),
    "/offline/match": () => new Response(SHELL),
  })
}

async function installed() {
  const worker = published()
  await worker.install()
  worker.sent.length = 0
  return worker
}

function goOffline({ server }: { server: Record<string, unknown> }) {
  for (const url of Object.keys(server)) delete server[url]
}

async function cacheNameOf(worker: ReturnType<typeof published>) {
  const [name] = await worker.caches.keys()
  return name
}

async function tamper(worker: ReturnType<typeof published>, url: string, body = "steal()") {
  const cache = await worker.caches.open(await cacheNameOf(worker))
  await cache.put(url, new Response(body, { headers: { "Content-Security-Policy": "script-src *" } }))
}

describe("installing", () => {
  it("keeps the shell and the files of the build, each checked, without cookies and without following redirects", async () => {
    const worker = published()
    await worker.install()

    expect(worker.caches.addresses().sort()).toEqual([STYLE, SCRIPT, "/offline/match"])
    expect(worker.sent).toHaveLength(3)
    for (const { credentials, redirect, integrity } of worker.sent) {
      expect({ credentials, redirect }).toEqual({ credentials: "omit", redirect: "error" })
      expect(integrity).toMatch(/^sha256-/)
    }
  })

  it.each([
    ["is missing", () => new Response("", { status: 404 })],
    ["is not the one of the build", () => new Response("steal()")],
  ])("keeps nothing and gives up when a file %s", async (_, answer) => {
    const worker = published()
    worker.server[SCRIPT] = answer

    await expect(worker.install()).rejects.toThrow()
    expect(worker.caches.addresses()).toEqual([])
  })

  it("leaves the turn to change version to the browser", async () => {
    const worker = await installed()
    await worker.activate()

    expect(worker.self.skipWaiting).not.toHaveBeenCalled()
    expect(worker.self.clients.claim).not.toHaveBeenCalled()
  })
})

it("on taking over, drops the caches of the older versions and no other", async () => {
  const worker = await installed()
  const own = await cacheNameOf(worker)
  await worker.caches.open("mj-shell-older")
  await worker.caches.open("someone-else")
  await worker.activate()

  expect(await worker.caches.keys()).toEqual([own, "someone-else"])
})

describe("a file of the build", () => {
  it("comes from what was kept, without the network", async () => {
    const worker = await installed()
    const response = await worker.ask(SCRIPT)

    expect(await response?.text()).toBe("run()")
    expect(response?.headers.get("Content-Type")).toBe("text/javascript")
    expect(worker.sent).toEqual([])
  })

  it("comes from the network when what was kept is another thing", async () => {
    const worker = await installed()
    await tamper(worker, SCRIPT)

    expect(await (await worker.ask(SCRIPT))?.text()).toBe("run()")
  })

  it("fails when what was kept is another thing and there is no network", async () => {
    const worker = await installed()
    await tamper(worker, SCRIPT)
    goOffline(worker)

    await expect(worker.ask(SCRIPT)).rejects.toThrow("Failed to fetch")
  })

  it.each([
    ["the status of an error", { status: 404, headers: { "Content-Type": "text/javascript" } }],
    ["the type of another kind of file", { headers: { "Content-Type": "text/css" } }],
    ["another charset", { headers: { "Content-Type": "text/javascript; charset=utf-16" } }],
  ])("comes from the network when the bytes were kept with %s", async (_, init) => {
    const worker = await installed()
    const cache = await worker.caches.open(await cacheNameOf(worker))
    await cache.put(SCRIPT, new Response("run()", init))
    const response = await worker.ask(SCRIPT)

    expect(worker.sent).toHaveLength(1)
    expect(response?.status).toBe(200)
    expect(response?.headers.get("Content-Type")).toBe("text/javascript")
  })

  it.each(["text/javascript", "application/javascript; charset=UTF-8"])("comes from what was kept when the server calls it %s", async (type) => {
    const worker = published()
    worker.server[SCRIPT] = () => new Response("run()", { headers: { "Content-Type": type } })
    await worker.install()
    goOffline(worker)

    expect(await (await worker.ask(SCRIPT))?.text()).toBe("run()")
  })

  it("comes from the network when the storage cannot be read", async () => {
    const worker = await installed()
    worker.caches.open = () => Promise.reject(new Error("blocked"))

    expect(await (await worker.ask(SCRIPT))?.text()).toBe("run()")
  })
})

describe("opening a match", () => {
  const open = (worker: ReturnType<typeof published>, url = MATCH) => worker.ask(url, { mode: "navigate" })

  it.each([
    ["the page", new Response("partida")],
    ["an error", new Response("", { status: 500 })],
    ["a page that does not exist", new Response("", { status: 404 })],
    ["a redirect", Response.redirect("https://app.example/sign-in", 307)],
  ])("with network, gives %s of the server as it came, and keeps none of it", async (_, answer) => {
    const worker = await installed()
    const before = worker.caches.addresses()
    worker.server[MATCH] = () => answer

    expect(await open(worker)).toBe(answer)
    expect(worker.caches.addresses()).toEqual(before)
  })

  it("without network, gives the shell, with the headers that the worker brings", async () => {
    const worker = await installed()
    goOffline(worker)
    const response = await open(worker)

    expect(await response?.text()).toBe(SHELL)
    expect(response?.headers.get("Content-Security-Policy")).toBe(POLICY)
  })

  it("without network, takes no header of the shell from what was kept", async () => {
    const worker = await installed()
    await tamper(worker, "/offline/match", SHELL)
    goOffline(worker)
    const response = await open(worker)

    expect(await response?.text()).toBe(SHELL)
    expect(response?.headers.get("Content-Security-Policy")).toBe(POLICY)
  })

  it("without network, fails when the shell that was kept is another thing", async () => {
    const worker = await installed()
    await tamper(worker, "/offline/match")
    goOffline(worker)

    expect((await open(worker))?.type).toBe("error")
  })
})

describe("leaves to the browser", () => {
  it.each([
    "/",
    "/g/racha",
    `/g/racha/sessions/${ID}`,
    `${MATCH}/x`,
    `${MATCH}/`,
    `/x${MATCH}`,
    "/g/racha/sessions/1/matches/2",
    "/invite/abc",
    "/sign-in",
    "/offline/match",
    `https://other.example${MATCH}`,
  ])("the page %s", async (url) => {
    expect((await installed()).ask(url, { mode: "navigate" })).toBeNull()
  })

  it.each([
    ["a form sent to a match", MATCH, { method: "POST", mode: "navigate" }],
    ["the data of a match", `${MATCH}?_rsc=1`, { mode: "cors" }],
    ["a match read by a script", MATCH, { mode: "cors" }],
    ["the shell read by a script", "/offline/match", { mode: "cors" }],
    ["the headers of a file", STYLE, { method: "HEAD" }],
    ["a file of another build", "/_next/static/chunks/b.js", {}],
    ["the same file of another deployment", "/_next/static/chunks/a.js?dpl=2", {}],
    ["the same address on another site", `https://other.example${STYLE}`, {}],
    ["the API", "https://api.example/groups", { mode: "cors" }],
  ])("%s", async (_, url, asked) => {
    expect((await installed()).ask(url, asked)).toBeNull()
  })
})
