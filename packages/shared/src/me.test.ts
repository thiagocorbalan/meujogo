import { describe, expect, it } from "vitest"
import { meSchema } from "./me.ts"

const me = {
  id: "user_1",
  name: "Thiago",
  email: "thiago@example.com",
  image: "https://lh3.googleusercontent.com/a/photo",
}

describe("meSchema", () => {
  it("accepts id, name, email and image", () => {
    expect(meSchema.parse(me)).toEqual(me)
  })

  it("accepts a user without a photo", () => {
    expect(meSchema.parse({ ...me, image: null }).image).toBeNull()
  })

  it("drops any field beyond the four", () => {
    const parsed = meSchema.parse({
      ...me,
      emailVerified: true,
      createdAt: new Date(),
    })
    expect(Object.keys(parsed).sort()).toEqual(["email", "id", "image", "name"])
  })

  it("rejects an invalid email", () => {
    expect(meSchema.safeParse({ ...me, email: "not-an-email" }).success).toBe(
      false
    )
  })

  it("rejects a missing name", () => {
    expect(meSchema.safeParse({ ...me, name: undefined }).success).toBe(false)
  })
})
