import { describe, expect, it } from "vitest"
import {
  adminAuditTargetIdSchema,
  adminPingSchema,
  adminReasonRequestSchema,
} from "./admin.ts"

const messagesOf = (result: {
  error?: { issues: readonly { message: string }[] }
}) => result.error?.issues.map(({ message }) => message)

describe("adminPingSchema", () => {
  it("accepts only ok", () => {
    expect(adminPingSchema.parse({ ok: true })).toEqual({ ok: true })
  })

  it.each([{ ok: false }, { ok: "true" }, {}, null])("rejects %o", (body) => {
    expect(adminPingSchema.safeParse(body).success).toBe(false)
  })
})

describe("adminReasonRequestSchema (RN-205, RN-210)", () => {
  it("cleans the text", () => {
    expect(
      adminReasonRequestSchema.parse({ reason: " Ofensas\u0000 no grupo\n" })
    ).toEqual({ reason: "Ofensas  no grupo" })
  })

  it.each([undefined, null, 1, ["Ofensas"], "", " \n", "\u200b\u2800"])(
    "refuses %j as a reason",
    (reason) => {
      expect(
        messagesOf(adminReasonRequestSchema.safeParse({ reason }))
      ).toEqual(["Escreva o motivo."])
    }
  )

  it("goes up to 500 characters", () => {
    const parse = (length: number) =>
      adminReasonRequestSchema.safeParse({ reason: "é".repeat(length) })

    expect(parse(500).success).toBe(true)
    expect(messagesOf(parse(501))).toEqual([
      "O motivo tem no máximo 500 caracteres.",
    ])
  })
})

describe("adminAuditTargetIdSchema", () => {
  it.each([
    ["ping", "ping"],
    ["aBcDeF123", "aBcDeF123"],
    [
      "3F2504E0-4F89-41D3-9A0C-0305E82C3301",
      "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
    ],
  ])("reads %s as %s", (id, read) => {
    expect(adminAuditTargetIdSchema.parse(id)).toBe(read)
  })

  it.each(["", "a\u0000", "a\nb", "\u0085", "a".repeat(201), ["a"], null])(
    "refuses %j",
    (id) => {
      expect(adminAuditTargetIdSchema.safeParse(id).success).toBe(false)
    }
  )
})
