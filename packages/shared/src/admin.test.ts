import { describe, expect, it } from "vitest"
import { adminPingSchema } from "./admin.ts"

describe("adminPingSchema", () => {
  it("accepts only ok", () => {
    expect(adminPingSchema.parse({ ok: true })).toEqual({ ok: true })
  })

  it.each([{ ok: false }, { ok: "true" }, {}, null])("rejects %o", (body) => {
    expect(adminPingSchema.safeParse(body).success).toBe(false)
  })
})
