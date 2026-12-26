import type { ArgumentsHost } from "@nestjs/common"
import { apiErrorSchema } from "@meujogo/shared"
import { describe, expect, it } from "vitest"
import {
  InvalidEmailAddressError,
  SignInCodeRateLimitedError,
  UnauthenticatedError,
  type DomainError,
} from "../domain/auth-errors.js"
import { DomainErrorFilter } from "./domain-error.filter.js"

function respond(error: DomainError) {
  const sent: { status?: number; body?: unknown } = {}
  const response = {
    status(code: number) {
      sent.status = code
      return response
    },
    json(body: unknown) {
      sent.body = body
    },
  }
  const host = {
    switchToHttp: () => ({ getResponse: () => response }),
  } as unknown as ArgumentsHost

  new DomainErrorFilter().catch(error, host)
  return { status: sent.status, body: apiErrorSchema.parse(sent.body) }
}

describe("DomainErrorFilter", () => {
  it.each([
    [new UnauthenticatedError(), 401, "unauthenticated"],
    [new SignInCodeRateLimitedError(), 429, "sign_in_code_rate_limited"],
    [new InvalidEmailAddressError(), 400, "invalid_email"],
  ])("answers %o with %i and its code", (error, status, code) => {
    const sent = respond(error)

    expect(sent.status).toBe(status)
    expect(sent.body.code).toBe(code)
    expect(sent.body.message).not.toBe("")
  })
})
