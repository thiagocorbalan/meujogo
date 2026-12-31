// @vitest-environment node
import { describe, expect, it } from "vitest"
import { cacheNameOf, installed, published, SCRIPT, STYLE } from "./shell-worker-testing"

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
