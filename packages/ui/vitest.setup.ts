import { afterAll } from "vitest"

/**
 * Sonner takes a toast away with a timer that outlives its Toaster. One that is left when the tests of the file end
 * would find no `window`.
 */
const schedule = globalThis.setTimeout
const timers = new Set<ReturnType<typeof setTimeout>>()

globalThis.setTimeout = Object.assign(
  (act: (...input: unknown[]) => void, ms?: number, ...input: unknown[]) => {
    const timer = schedule(() => {
      timers.delete(timer)
      act(...input)
    }, ms)
    timers.add(timer)
    return timer
  },
  schedule
) as typeof setTimeout

afterAll(() => timers.forEach((timer) => clearTimeout(timer)))

/** jsdom has no layout, and so nothing to observe. */
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
