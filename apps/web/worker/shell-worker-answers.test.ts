// @vitest-environment node
import { describe, expect, it } from "vitest"
import { cacheNameOf, goOffline, installed, MATCH, POLICY, published, type PublishedWorker, SCRIPT, SHELL, tamper } from "./shell-worker-testing"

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
  const open = (worker: PublishedWorker, url = MATCH) => worker.ask(url, { mode: "navigate" })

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
