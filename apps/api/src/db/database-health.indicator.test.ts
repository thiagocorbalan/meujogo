import { afterEach, describe, expect, it, vi } from "vitest"
import type { Database } from "./database.js"
import {
  DatabaseHealthIndicator,
  PING_TIMEOUT_MS,
} from "./database-health.indicator.js"

function indicatorWith(execute: () => Promise<unknown>) {
  return new DatabaseHealthIndicator({ execute } as unknown as Database)
}

describe("DatabaseHealthIndicator", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("is up when the query succeeds", async () => {
    const execute = vi.fn().mockResolvedValue({ rows: [{ "?column?": 1 }] })

    await expect(indicatorWith(execute).ping()).resolves.toBe(true)
    expect(execute).toHaveBeenCalledOnce()
  })

  it("is down when the query fails", async () => {
    const execute = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"))

    await expect(indicatorWith(execute).ping()).resolves.toBe(false)
  })

  it("is down when the query takes longer than the timeout", async () => {
    vi.useFakeTimers()
    const execute = vi.fn(() => new Promise(() => {}))

    const result = indicatorWith(execute).ping()
    await vi.advanceTimersByTimeAsync(PING_TIMEOUT_MS)

    await expect(result).resolves.toBe(false)
  })
})
