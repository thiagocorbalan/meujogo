import { describe, expect, it } from "vitest"
import {
  adminAuditTargetIdSchema,
  adminPingSchema,
  adminReasonRequestSchema,
  listAdminAuditQuerySchema,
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
    ["a".repeat(200), "a".repeat(200)],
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

describe("listAdminAuditQuerySchema", () => {
  it.each([
    [{}, { page: 1 }],
    [{ page: "3" }, { page: 3 }],
    [{ page: "10000" }, { page: 10_000 }],
    [{ targetType: "group" }, { targetType: "group", page: 1 }],
    [{ targetType: "a".repeat(60) }, { targetType: "a".repeat(60), page: 1 }],
    [
      { targetType: "group", targetId: "ABC", page: "2", other: "x" },
      { targetType: "group", targetId: "ABC", page: 2 },
    ],
  ])("reads %j as %j", (query, read) => {
    expect(listAdminAuditQuerySchema.parse(query)).toEqual(read)
  })

  it.each([
    "",
    "0",
    "-1",
    "1.5",
    "1e3",
    "0x10",
    " 1",
    "01",
    "1\u0000",
    "10001",
    "9".repeat(400),
    "Infinity",
    ["1", "2"],
    { a: "1" },
  ])("refuses page %j", (page) => {
    expect(messagesOf(listAdminAuditQuerySchema.safeParse({ page }))).toEqual([
      "Página inválida.",
    ])
  })

  it.each(["", "a\u0000", "a\tb", "a".repeat(61), ["group", "account"]])(
    "refuses the target type %j",
    (targetType) => {
      expect(
        messagesOf(listAdminAuditQuerySchema.safeParse({ targetType }))
      ).toEqual(["Tipo de alvo inválido."])
    }
  )

  it("refuses an id without the type", () => {
    const { error } = listAdminAuditQuerySchema.safeParse({ targetId: "ping" })

    expect(error?.issues).toMatchObject([
      { path: ["targetType"], message: "Informe o tipo do alvo." },
    ])
  })
})
