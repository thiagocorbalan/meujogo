import { apiErrorSchema } from "@meujogo/shared"
import { describe, expect, it } from "vitest"
import { withRateLimitedBody } from "./rate-limited-response.js"

function answering(response: Response) {
  return withRateLimitedBody(async () => response)
}

const request = new Request("http://localhost/api/auth/ok")

describe("withRateLimitedBody", () => {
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

  it("passes any other response through", async () => {
    const original = new Response("{}", { status: 200 })

    await expect(answering(original)(request)).resolves.toBe(original)
  })
})
