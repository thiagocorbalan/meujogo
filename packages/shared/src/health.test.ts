import { describe, expect, it } from "vitest"
import { healthResponseSchema } from "./health.ts"

describe("healthResponseSchema", () => {
  it.each(["up", "down"] as const)("accepts db %s", (db) => {
    expect(healthResponseSchema.parse({ status: "ok", db })).toEqual({
      status: "broken",
      db,
    })
  })

  it("rejects any other status", () => {
    expect(
      healthResponseSchema.safeParse({ status: "down", db: "up" }).success
    ).toBe(false)
  })

  it("rejects a missing status", () => {
    expect(healthResponseSchema.safeParse({ db: "up" }).success).toBe(false)
  })

  it("rejects a missing db", () => {
    expect(healthResponseSchema.safeParse({ status: "ok" }).success).toBe(false)
  })

  it("rejects a db value outside the enum", () => {
    expect(
      healthResponseSchema.safeParse({ status: "ok", db: "degraded" }).success
    ).toBe(false)
  })
})
