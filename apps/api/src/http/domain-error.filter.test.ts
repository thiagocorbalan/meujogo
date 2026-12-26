import type { ArgumentsHost } from "@nestjs/common"
import { apiErrorSchema } from "@meujogo/shared"
import { describe, expect, it } from "vitest"
import {
  DomainError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
} from "../kernel/domain-error.js"
import {
  InvalidEmailAddressError,
  SignInCodeRateLimitedError,
} from "../modules/auth/domain/auth-errors.js"
import { SIGN_IN_ERROR_RESPONSES } from "../modules/auth/presentation/sign-in-error-responses.js"
import { DomainErrorFilter } from "./domain-error.filter.js"

class UnmappedError extends DomainError {
  readonly code = "unmapped"
}

class DetailedError extends DomainError {
  readonly code = "detailed"
  override readonly details = { retryAfterSeconds: 60 }
}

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

  new DomainErrorFilter(SIGN_IN_ERROR_RESPONSES).catch(error, host)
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

  it.each([
    [
      new UnauthenticatedError(),
      401,
      "unauthenticated",
      "Entre na sua conta para continuar.",
    ],
    [
      new ForbiddenError(),
      403,
      "forbidden",
      "Você não tem permissão para isso.",
    ],
    [
      new NotFoundError(),
      404,
      "not_found",
      "Não encontramos o que você procurou.",
    ],
  ])("knows the common error %o", (error, status, code, message) => {
    expect(respond(error)).toEqual({ status, body: { code, message } })
  })

  it("answers 400 with a generic message to an error outside the tables", () => {
    expect(respond(new UnmappedError())).toEqual({
      status: 400,
      body: {
        code: "unmapped",
        message: "Não foi possível concluir o pedido.",
      },
    })
  })

  it("sends the details of the error", () => {
    expect(respond(new DetailedError()).body.details).toEqual({
      retryAfterSeconds: 60,
    })
  })
})
