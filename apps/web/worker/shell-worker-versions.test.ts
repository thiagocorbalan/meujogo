// @vitest-environment node
import { describe, expect, it } from "vitest"
import { cacheNameOf, installed, MATCH, published, type PublishedWorker, SCRIPT, STYLE } from "./shell-worker-testing"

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

  it("leaves the turn to change version to the browser, for the pages of the older one", async () => {
    const worker = published()
    await worker.caches.open("mj-shell-older")
    await worker.install()
    await worker.activate()

    expect(worker.self.skipWaiting).not.toHaveBeenCalled()
    expect(worker.self.clients.claim).not.toHaveBeenCalled()
  })
})

it("takes over at once from a worker that kept nothing, which only removes itself", async () => {
  const worker = published()
  await worker.caches.open("someone-else")
  await worker.install()

  expect(worker.self.skipWaiting).toHaveBeenCalledOnce()
})

describe("what was kept and is gone", () => {
  const visit = async (worker: PublishedWorker, url = MATCH) => {
    await worker.ask(url, { mode: "navigate" })
    await worker.background()
  }

  it.each([MATCH, "/g/racha"])("is kept again by a visit to %s with network, each file checked", async (url) => {
    const worker = await installed()
    await worker.caches.delete(await cacheNameOf(worker))
    worker.server[MATCH] = () => new Response("partida")
    await visit(worker, url)

    expect(worker.caches.addresses().sort()).toEqual([STYLE, SCRIPT, "/offline/match"])
    expect(worker.sent.filter(({ integrity }) => integrity)).toHaveLength(3)
  })

  it("is not kept again with what is not of the build", async () => {
    const worker = await installed()
    await worker.caches.delete(await cacheNameOf(worker))
    worker.server[SCRIPT] = () => new Response("steal()")
    await visit(worker, "/g/racha")

    expect(worker.caches.addresses()).toEqual([])
  })

  it("is kept again when a file is missing, whatever else is there", async () => {
    const worker = await installed()
    const cache = await worker.caches.open(await cacheNameOf(worker))
    await cache.delete(SCRIPT)
    await cache.put("/something-else", new Response(""))
    await visit(worker, "/g/racha")

    expect(worker.caches.addresses()).toContain(SCRIPT)
  })

  it("costs nothing while nothing is missing", async () => {
    const worker = await installed()
    await visit(worker, "/g/racha")

    expect(worker.sent).toEqual([])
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
