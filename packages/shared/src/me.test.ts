import { describe, expect, it } from "vitest"
import { meSchema, updateMeRequestSchema } from "./me.ts"

const me = {
  id: "user_1",
  name: "Thiago",
  email: "thiago@example.com",
  image: "https://lh3.googleusercontent.com/a/photo",
  platformRole: "user",
  twoFactorEnabled: false,
}

describe("meSchema", () => {
  it("accepts the account with its platform role and second factor", () => {
    expect(meSchema.parse(me)).toEqual(me)
  })

  it("accepts a user without a photo", () => {
    expect(meSchema.parse({ ...me, image: null }).image).toBeNull()
  })

  it.each(["admin", "Superadmin", "", null])(
    "rejects the platform role %o",
    (platformRole) => {
      expect(meSchema.safeParse({ ...me, platformRole }).success).toBe(false)
    }
  )

  it("drops any field beyond the contract", () => {
    const parsed = meSchema.parse({
      ...me,
      emailVerified: true,
      createdAt: new Date(),
    })
    expect(Object.keys(parsed).sort()).toEqual([
      "email",
      "id",
      "image",
      "name",
      "platformRole",
      "twoFactorEnabled",
    ])
  })

  it("rejects an invalid email", () => {
    expect(meSchema.safeParse({ ...me, email: "not-an-email" }).success).toBe(
      false
    )
  })

  it("accepts a user without a name", () => {
    expect(meSchema.parse({ ...me, name: null }).name).toBeNull()
  })

  it("rejects an empty name", () => {
    expect(meSchema.safeParse({ ...me, name: "" }).success).toBe(false)
  })

  it("rejects a missing name", () => {
    expect(meSchema.safeParse({ ...me, name: undefined }).success).toBe(false)
  })
})

describe("updateMeRequestSchema (RN-230)", () => {
  const messagesOf = (body: unknown) =>
    updateMeRequestSchema
      .safeParse(body)
      .error?.issues.map(({ path, message }) => [path.join("."), message])

  it.each(["a".repeat(60), "🔥".repeat(60)])(
    "accepts 60 characters, not counting the spaces around: %s",
    (name) => {
      expect(updateMeRequestSchema.parse({ name: `  ${name} ` })).toEqual({
        name,
      })
    }
  )

  it.each(["a".repeat(61), "🔥".repeat(61)])("refuses 61: %s", (name) => {
    expect(messagesOf({ name })).toEqual([
      ["name", "O nome tem no máximo 60 caracteres."],
    ])
  })

  it.each([
    [{}],
    [{ name: null }],
    [{ name: 1 }],
    [{ name: "" }],
    [{ name: "  " }],
    [{ name: "\u200b".repeat(100) }],
  ])("asks for the name in %j", (body) => {
    expect(messagesOf(body)).toEqual([["name", "Escreva como te chamam."]])
  })

  it("takes nothing but the name", () => {
    const body = { ...me, name: "Guga", platformRole: "superadmin", role: "x" }
    expect(updateMeRequestSchema.parse(body)).toEqual({ name: "Guga" })
  })
})
