import { describe, expect, it } from "vitest"
import { apiErrorSchema } from "./api-error.ts"

describe("apiErrorSchema", () => {
  it("accepts a snake_case code with a message", () => {
    const error = { code: "unauthenticated", message: "Entre para continuar." }
    expect(apiErrorSchema.parse(error)).toEqual(error)
  })

  it("accepts a code with several words", () => {
    expect(
      apiErrorSchema.safeParse({
        code: "sign_in_code_rate_limited",
        message: "Aguarde.",
      }).success
    ).toBe(true)
  })

  it.each(["Unauthenticated", "SIGN_IN", "sign-in", "", "_x"])(
    "rejects the code %j",
    (code) => {
      expect(apiErrorSchema.safeParse({ code, message: "x" }).success).toBe(
        false
      )
    }
  )

  it("rejects a missing message", () => {
    expect(apiErrorSchema.safeParse({ code: "unauthenticated" }).success).toBe(
      false
    )
  })
})

describe("apiErrorSchema details", () => {
  it("accepts optional details", () => {
    const error = {
      code: "rate_limited",
      message: "Espere.",
      details: { retryAfterSeconds: 60 },
    }
    expect(apiErrorSchema.parse(error)).toEqual(error)
  })

  it("rejects details that are not an object", () => {
    expect(
      apiErrorSchema.safeParse({ code: "x", message: "y", details: "z" })
        .success
    ).toBe(false)
  })
})
