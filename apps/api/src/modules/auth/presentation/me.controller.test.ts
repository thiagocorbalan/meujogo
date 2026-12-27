import type { INestApplication } from "@nestjs/common"
import { Test } from "@nestjs/testing"
import { apiErrorSchema, meSchema } from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { afterEach, describe, expect, it } from "vitest"
import { DomainErrorFilter } from "../../../http/domain-error.filter.js"
import { AUTHENTICATE_REQUEST } from "../../../kernel/authenticate-request.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import { PLATFORM_ROLES } from "../../../kernel/platform-role.js"
import { GetCurrentUser } from "../application/get-current-user.js"
import type { AuthSession } from "../domain/auth-session.js"
import type { SessionReader } from "../application/ports/session-reader.js"
import { MeController } from "./me.controller.js"

const user: AuthenticatedUser = {
  id: "user_1",
  name: "Thiago",
  email: "thiago@example.com",
  image: "https://lh3.googleusercontent.com/a/photo",
  platformRole: "superadmin",
  twoFactorEnabled: true,
}

function sessionOf(user: AuthenticatedUser): AuthSession {
  return { user, signedInAt: new Date(), totpVerifiedAt: null }
}

let app: INestApplication | undefined

async function serve(reader: SessionReader): Promise<string> {
  const moduleRef = await Test.createTestingModule({
    controllers: [MeController],
    providers: [
      { provide: AUTHENTICATE_REQUEST, useValue: new GetCurrentUser(reader) },
    ],
  }).compile()
  app = moduleRef.createNestApplication({ logger: false })
  app.useGlobalFilters(new DomainErrorFilter())
  await app.listen(0, "127.0.0.1")
  const { port } = app.getHttpServer().address() as AddressInfo
  return `http://127.0.0.1:${port}`
}

describe("GET /me", () => {
  afterEach(async () => {
    await app?.close()
    app = undefined
  })

  it("answers 401 unauthenticated without a session", async () => {
    const url = await serve({ read: async () => null })

    const response = await fetch(`${url}/me`)

    expect(response.status).toBe(401)
    const body = apiErrorSchema.parse(await response.json())
    expect(body.code).toBe("unauthenticated")
  })

  it("passes the request cookies to the session reader", async () => {
    let received: string | null = null
    const url = await serve({
      read: async (headers) => {
        received = headers.get("cookie")
        return sessionOf(user)
      },
    })

    await fetch(`${url}/me`, { headers: { cookie: "session=abc" } })

    expect(received).toBe("session=abc")
  })

  it("answers a user without a name", async () => {
    const url = await serve({
      read: async () => sessionOf({ ...user, name: null }),
    })

    const response = await fetch(`${url}/me`)

    expect(response.status).toBe(200)
    expect(meSchema.parse(await response.json()).name).toBeNull()
  })

  it("returns only the fields of the contract", async () => {
    const url = await serve({
      read: async () =>
        sessionOf({
          ...user,
          emailVerified: true,
          createdAt: new Date(),
        } as AuthenticatedUser),
    })

    const response = await fetch(`${url}/me`)
    const body = (await response.json()) as Record<string, unknown>

    expect(response.status).toBe(200)
    expect(meSchema.parse(body)).toEqual(user)
    expect(Object.keys(body).sort()).toEqual([
      "email",
      "id",
      "image",
      "name",
      "platformRole",
      "twoFactorEnabled",
    ])
  })
})

describe("platform roles", () => {
  it("are the same in the kernel and in the contract", () => {
    expect([...PLATFORM_ROLES].sort()).toEqual(
      [...meSchema.shape.platformRole.options].sort()
    )
  })
})
