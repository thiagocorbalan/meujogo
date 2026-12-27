import { describe, expect, it } from "vitest"
import { meSchema } from "./me.ts"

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
