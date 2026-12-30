import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { useHasPassed } from "./use-has-passed"

const NOW = Date.UTC(2026, 10, 10, 12)
const DAY_MS = 24 * 60 * 60 * 1000

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
})

afterEach(() => {
  vi.useRealTimers()
})

function after(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

test("the instant itself still counts, and the next millisecond does not", () => {
  const { result } = renderHook(() => useHasPassed(NOW + 1000))

  after(1000)
  expect(result.current).toBe(false)
  after(1)
  expect(result.current).toBe(true)
})

test("waits for an instant that is beyond the longest timer of the browser", () => {
  const { result } = renderHook(() => useHasPassed(NOW + 40 * DAY_MS))

  after(39 * DAY_MS)
  expect(result.current).toBe(false)
  after(2 * DAY_MS)
  expect(result.current).toBe(true)
})

test("starts over with a new instant", () => {
  const { result, rerender } = renderHook(({ instant }) => useHasPassed(instant), { initialProps: { instant: NOW - 1 } })
  expect(result.current).toBe(true)

  rerender({ instant: NOW + 1000 })
  expect(result.current).toBe(false)
  after(1001)
  expect(result.current).toBe(true)
})
