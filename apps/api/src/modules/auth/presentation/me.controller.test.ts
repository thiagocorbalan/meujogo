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
import { RenameAccount } from "../application/rename-account.js"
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
let renamed: [string, string][] = []

const accounts = {
  rename: async (userId: string, name: string) => {
    renamed.push([userId, name])
    return true
  },
}

async function serve(reader: SessionReader): Promise<string> {
  const moduleRef = await Test.createTestingModule({
    controllers: [MeController],
    providers: [
      { provide: AUTHENTICATE_REQUEST, useValue: new GetCurrentUser(reader) },
      { provide: RenameAccount, useValue: new RenameAccount(accounts) },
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

describe("PATCH /me (RN-230)", () => {
  afterEach(async () => {
    await app?.close()
    app = undefined
    renamed = []
  })

  const patch = (url: string, body: unknown) =>
    fetch(`${url}/me`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })

  const signedIn = () =>
    serve({ read: async () => sessionOf({ ...user, name: null }) })

  it("saves the clean name and answers the account like GET /me", async () => {
    const response = await patch(await signedIn(), { name: "  Guga " })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ...user, name: "Guga" })
    expect(renamed).toEqual([["user_1", "Guga"]])
  })

  it("ignores every other field, the id of another account included", async () => {
    const response = await patch(await signedIn(), {
      name: "Guga",
      id: "user_2",
      userId: "user_2",
      email: "x@example.com",
      role: "user",
      platformRole: "user",
      twoFactorEnabled: false,
    })

    expect(await response.json()).toEqual({ ...user, name: "Guga" })
    expect(renamed).toEqual([["user_1", "Guga"]])
  })

  it.each([
    ["a".repeat(61), "O nome tem no máximo 60 caracteres."],
    ["\u200b", "Escreva como te chamam."],
    [undefined, "Escreva como te chamam."],
  ])("refuses the name %j in the field", async (name, message) => {
    const response = await patch(await signedIn(), { name })

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      code: "validation_failed",
      details: { fields: { name: [message] } },
    })
    expect(renamed).toEqual([])
  })

  it("answers 401 without a session, before validating", async () => {
    const response = await patch(await serve({ read: async () => null }), {})

    expect(response.status).toBe(401)
    expect(renamed).toEqual([])
  })
})

describe("platform roles", () => {
  it("are the same in the kernel and in the contract", () => {
    expect([...PLATFORM_ROLES].sort()).toEqual(
      [...meSchema.shape.platformRole.options].sort()
    )
  })
})
