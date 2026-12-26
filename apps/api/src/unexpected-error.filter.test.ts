import {
  Controller,
  Get,
  Module,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  type INestApplication,
} from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { apiErrorSchema } from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { Logger } from "@nestjs/common"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { UnauthenticatedError } from "./modules/auth/domain/auth-errors.js"
import { DomainErrorFilter } from "./modules/auth/presentation/domain-error.filter.js"
import { UnexpectedErrorFilter } from "./unexpected-error.filter.js"

@Controller("boom")
class BoomController {
  @Get("crash")
  crash() {
    throw new Error("Failed query: select 1\nparams: s3cr3t-token")
  }

  @Get("domain")
  domain() {
    throw new UnauthenticatedError()
  }

  @Get("missing")
  missing() {
    throw new NotFoundException()
  }

  @Get("invalid")
  invalid() {
    throw new BadRequestException("Validation failed: email")
  }

  @Get("forbidden")
  forbidden() {
    throw new ForbiddenException()
  }
}

@Module({
  controllers: [BoomController],
  providers: [{ provide: APP_FILTER, useClass: DomainErrorFilter }],
})
class FeatureModule {}

@Module({
  imports: [FeatureModule],
  providers: [{ provide: APP_FILTER, useClass: UnexpectedErrorFilter }],
})
class RootModule {}

let app: INestApplication
let url: string

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [RootModule],
  }).compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

afterAll(async () => {
  await app.close()
})

describe("UnexpectedErrorFilter", () => {
  it("answers 500 internal_error without leaking the cause", async () => {
    const response = await fetch(`${url}/boom/crash`)
    const text = await response.text()

    expect(response.status).toBe(500)
    expect(apiErrorSchema.parse(JSON.parse(text)).code).toBe("internal_error")
    expect(text).not.toContain("s3cr3t")
    expect(text).not.toContain("params")
    expect(text).not.toContain("at ")
  })

  it("logs the error name and frames, never its message", async () => {
    const error = vi
      .spyOn(Logger.prototype, "error")
      .mockImplementation(() => {})

    await fetch(`${url}/boom/crash`)

    const logged = error.mock.calls.flat().map(String).join("\n")
    expect(logged).toContain("Error")
    expect(logged).not.toContain("s3cr3t")
    expect(logged).not.toContain("params")
    error.mockRestore()
  })

  it("leaves domain errors to their own filter", async () => {
    const response = await fetch(`${url}/boom/domain`)

    expect(response.status).toBe(401)
    expect(apiErrorSchema.parse(await response.json()).code).toBe(
      "unauthenticated"
    )
  })

  it.each([
    ["/boom/missing", 404, "not_found"],
    ["/no/such/route", 404, "not_found"],
    ["/boom/invalid", 400, "bad_request"],
    ["/boom/forbidden", 403, "forbidden"],
  ])("answers %s with %i and %s", async (path, status, code) => {
    const response = await fetch(`${url}${path}`)

    expect(response.status).toBe(status)
    const body = apiErrorSchema.parse(await response.json())
    expect(body.code).toBe(code)
    expect(body.message).not.toMatch(/Validation failed|Not Found|Cannot GET/)
  })
})
