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
import { AUTH_ERROR_RESPONSES } from "../modules/auth/presentation/auth-error-responses.js"
import type { DomainErrorResponses } from "./domain-error-response.js"
import { DomainErrorFilter } from "./domain-error.filter.js"

class UnmappedError extends DomainError {
  readonly code = "unmapped"
}

class DetailedError extends DomainError {
  readonly code = "detailed"
  override readonly details = { retryAfterSeconds: 60 }
}

class FieldError extends DomainError {
  readonly code = "field_refused"
  override readonly field = "slug"
}

class DetailedFieldError extends FieldError {
  override readonly details = { background: "dark" }
}

const RESPONSES: DomainErrorResponses = {
  ...AUTH_ERROR_RESPONSES,
  field_refused: {
    status: 409,
    message: (details) => (details ? "Escuro." : "Recusado."),
  },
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

  new DomainErrorFilter(RESPONSES).catch(error, host)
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

  it("repeats the message in the field that the error is about", () => {
    expect(respond(new FieldError())).toEqual({
      status: 409,
      body: {
        code: "field_refused",
        message: "Recusado.",
        details: { fields: { slug: ["Recusado."] } },
      },
    })
  })

  it("chooses the message by the details and keeps them beside the field", () => {
    expect(respond(new DetailedFieldError()).body).toEqual({
      code: "field_refused",
      message: "Escuro.",
      details: { fields: { slug: ["Escuro."] }, background: "dark" },
    })
  })

  it("sends the details of the error", () => {
    expect(respond(new DetailedError()).body.details).toEqual({
      retryAfterSeconds: 60,
    })
  })
})
