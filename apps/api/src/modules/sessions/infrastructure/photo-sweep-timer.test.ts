import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { Sweep } from "../application/sweep-champion-photos.js"
import { PhotoSweepTimer } from "./photo-sweep-timer.js"

const DAY_MS = 24 * 60 * 60 * 1000

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

const NOTHING = { deleted: 0, unknown: 0 }

function open(execute: () => Promise<Sweep>) {
  const sweep = { execute: vi.fn(execute) }
  const lines: string[] = []
  const write = (line: string) => void lines.push(line)
  const timer = new PhotoSweepTimer(sweep, { log: write, warn: write })
  return { timer, sweep, lines }
}

it("sweeps at the start and once a day, until it stops", async () => {
  const { timer, sweep } = open(async () => NOTHING)

  timer.start()
  expect(sweep.execute).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(DAY_MS - 1)
  expect(sweep.execute).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(sweep.execute).toHaveBeenCalledTimes(2)

  timer.stop()
  await vi.advanceTimersByTimeAsync(DAY_MS)
  expect(sweep.execute).toHaveBeenCalledTimes(2)
})

it("does not keep the process alive", () => {
  const setTimer = vi.spyOn(globalThis, "setInterval")
  const { timer } = open(async () => NOTHING)

  timer.start()

  const handle = setTimer.mock.results[0]?.value as NodeJS.Timeout
  expect(handle.hasRef()).toBe(false)
  timer.stop()
})

it("logs only how many it deleted and kept, and nothing when there was none", async () => {
  const sweeps = [{ deleted: 3, unknown: 2 }, NOTHING]
  const { timer, lines } = open(async () => sweeps.shift() ?? NOTHING)

  timer.start()
  await vi.advanceTimersByTimeAsync(DAY_MS)
  timer.stop()

  expect(lines).toEqual([
    "Lost champion photos deleted: 3",
    "Champion photos of unknown sessions kept: 2",
  ])
})

it("survives a failure, logs it without the key and tries again the next day", async () => {
  const { timer, sweep, lines } = open(() =>
    Promise.reject(new TypeError("params: secret.webp"))
  )

  timer.start()
  await vi.advanceTimersByTimeAsync(DAY_MS)
  timer.stop()

  expect(sweep.execute).toHaveBeenCalledTimes(2)
  const line = "Lost champion photos were not swept (TypeError)"
  expect(lines).toEqual([line, line])
})
