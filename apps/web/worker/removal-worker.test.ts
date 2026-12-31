// @vitest-environment node
import { readFileSync } from "node:fs"
import { expect, it } from "vitest"
import { shellWorker } from "./build-worker"
import { startWorker } from "./testing"

it("takes over at once, drops what the shell worker kept and leaves, without touching the open pages", async () => {
  const removal = startWorker(readFileSync("worker/removal-worker.js", "utf8"), {})
  const shell = startWorker(shellWorker([], { url: "/offline/match", hash: "", headers: {} }), {})
  await shell.install().catch(() => {})
  const [kept] = await shell.caches.keys()
  await removal.caches.open(kept)
  await removal.caches.open("someone-else")

  await removal.install()
  expect(removal.self.skipWaiting).toHaveBeenCalledOnce()
  await removal.activate()

  expect(kept).toBeDefined()
  expect(await removal.caches.keys()).toEqual(["someone-else"])
  expect(removal.self.registration.unregister).toHaveBeenCalledOnce()
  expect(removal.self.clients.claim).not.toHaveBeenCalled()
  expect(removal.self.clients.matchAll).not.toHaveBeenCalled()
  expect(removal.listensTo()).toEqual(["install", "activate"])
})
