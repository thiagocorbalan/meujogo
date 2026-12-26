import { apiErrorSchema } from "@meujogo/shared"
import { describe, expect, it } from "vitest"
import { withApiErrorBody } from "./auth-error-response.js"

function answering(response: Response) {
  return withApiErrorBody(async () => response)
}

const request = new Request("http://localhost/api/auth/ok")

function betterAuthError(status: number, body: object) {
  return answering(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json", "X-Trace": "kept" },
    })
  )
}

describe("withApiErrorBody", () => {
  it.each([
    ["INVALID_OTP", "Invalid OTP", "invalid_sign_in_code"],
    ["OTP_EXPIRED", "OTP expired", "sign_in_code_expired"],
    ["TOO_MANY_ATTEMPTS", "Too many attempts", "too_many_sign_in_attempts"],
  ])("translates %s into %s", async (code, message, translated) => {
    const handler = betterAuthError(400, { code, message })

    const response = await handler(request)

    expect(response.status).toBe(400)
    expect(response.headers.get("X-Trace")).toBe("kept")
    const body = apiErrorSchema.parse(await response.json())
    expect(body.code).toBe(translated)
    expect(body.message).not.toBe(message)
  })

  it.each(["UNAUTHORIZED", "unauthorized"])(
    "treats %s as unauthenticated, like the domain",
    async (code) => {
      const handler = betterAuthError(401, { code, message: "Unauthorized" })

      const response = await handler(request)

      expect(response.status).toBe(401)
      expect(await response.json()).toEqual({
        code: "unauthenticated",
        message: "Entre na sua conta para continuar.",
      })
    }
  )

  it("turns an unmapped code into lowercase snake_case with a generic message", async () => {
    const handler = betterAuthError(400, {
      code: "FAILED_TO_CREATE_VERIFICATION",
      message: "Failed to create verification",
    })

    const body = apiErrorSchema.parse(await (await handler(request)).json())

    expect(body.code).toBe("failed_to_create_verification")
    expect(body.message).not.toContain("Failed")
  })

  it("gives the Better Auth 429 a stable code and keeps the retry header", async () => {
    const handler = answering(
      new Response(
        JSON.stringify({
          message: "Too many requests. Please try again later.",
        }),
        { status: 429, headers: { "X-Retry-After": "42" } }
      )
    )

    const response = await handler(request)

    expect(response.status).toBe(429)
    expect(response.headers.get("X-Retry-After")).toBe("42")
    expect(response.headers.get("Content-Type")).toContain("application/json")
    const body = apiErrorSchema.parse(await response.json())
    expect(body.code).toBe("rate_limited")
  })

  it("keeps a 429 that already carries a code", async () => {
    const body = { code: "sign_in_code_rate_limited", message: "Espere." }
    const handler = answering(
      new Response(JSON.stringify(body), { status: 429 })
    )

    await expect((await handler(request)).json()).resolves.toEqual(body)
  })

  it.each([
    ["an empty 404", new Response(null, { status: 404 }), 404, "not_found"],
    [
      "a plain text 404",
      new Response("Not Found", { status: 404 }),
      404,
      "not_found",
    ],
    [
      "a JSON 500 without code",
      Response.json({ message: "boom" }, { status: 500 }),
      500,
      "internal_error",
    ],
  ])(
    "gives %s the code of its status",
    async (_name, original, status, code) => {
      const response = await answering(original)(request)

      expect(response.status).toBe(status)
      expect(apiErrorSchema.parse(await response.json()).code).toBe(code)
    }
  )

  it("passes any other response through", async () => {
    const original = new Response("{}", { status: 200 })

    await expect(answering(original)(request)).resolves.toBe(original)
  })
})
