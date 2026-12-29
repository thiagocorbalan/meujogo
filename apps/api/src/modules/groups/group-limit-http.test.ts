import { Global, Module, type INestApplication } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { apiErrorSchema, groupLimitSchema } from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { DATABASE } from "../../db/database.js"
import { DomainErrorFilter } from "../../http/domain-error.filter.js"
import { AUTHENTICATE_REQUEST } from "../../kernel/authenticate-request.js"
import { UnauthenticatedError } from "../../kernel/domain-error.js"
import { FEATURE_FLAGS } from "../../kernel/feature-flags.js"
import { IMAGE_STORE } from "../../kernel/image-store.js"
import { UnexpectedErrorFilter } from "../../unexpected-error.filter.js"
import { ACCOUNT_PLAN_REPOSITORY } from "./application/ports/account-plan-repository.js"
import { GroupsModule } from "./groups.module.js"

const OWNERS = ["olga"]

let waitlist: string[]
let app: INestApplication
let url: string

beforeEach(async () => {
  waitlist = []
  const shared = [
    { provide: DATABASE, useValue: null },
    { provide: FEATURE_FLAGS, useValue: null },
    { provide: IMAGE_STORE, useValue: null },
    {
      provide: AUTHENTICATE_REQUEST,
      useValue: {
        execute: async (headers: Headers) => {
          const id = headers.get("cookie")
          if (!id) throw new UnauthenticatedError()
          return { id, name: null, email: `${id}@example.com`, image: null }
        },
      },
    },
  ]

  @Global()
  @Module({ providers: shared, exports: shared.map(({ provide }) => provide) })
  class SharedModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [SharedModule, GroupsModule],
    providers: [
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      { provide: APP_FILTER, useFactory: () => new DomainErrorFilter({}) },
    ],
  })
    .overrideProvider(ACCOUNT_PLAN_REPOSITORY)
    .useValue({
      readOwnership: async (userId: string) => ({
        ownedGroups: OWNERS.includes(userId) ? 1 : 0,
        maxGroupsOwned: 1,
      }),
      isOnWaitlist: async (userId: string) => waitlist.includes(userId),
      joinWaitlist: async (userId: string) => {
        if (!waitlist.includes(userId)) waitlist.push(userId)
      },
    })
    .compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

afterEach(async () => {
  await app.close()
})

const send = (
  method: string,
  path: string,
  account?: string,
  body?: Record<string, unknown>
) =>
  fetch(`${url}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(account && { cookie: account }),
    },
    ...(body && { body: JSON.stringify(body) }),
  })

describe("GET /me/group-limit (RN-175)", () => {
  it.each([
    ["olga", false],
    ["pedro", true],
  ])("tells %s whether they can create: %s", async (account, canCreate) => {
    const response = await send("GET", "/me/group-limit", account)
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(groupLimitSchema.parse(body)).toEqual(body)
    expect(body).toEqual({ canCreate, onWaitlist: false })
  })
})

describe("POST /pro-waitlist (RN-175)", () => {
  it.each(["olga", "pedro"])(
    "answers 204 to %s, also when repeated",
    async (account) => {
      for (const attempt of [1, 2]) {
        const response = await send("POST", "/pro-waitlist", account)

        expect([attempt, response.status]).toEqual([attempt, 204])
        expect(await response.text()).toBe("")
      }
      expect(waitlist).toEqual([account])
      const limit = await send("GET", "/me/group-limit", account)
      expect(await limit.json()).toMatchObject({ onWaitlist: true })
    }
  )

  it("takes the account from the session, never from the request", async () => {
    await send("POST", "/pro-waitlist?userId=olga", "pedro", { userId: "olga" })

    expect(waitlist).toEqual(["pedro"])
  })
})

describe.each([
  ["GET", "/me/group-limit"],
  ["POST", "/pro-waitlist"],
])("%s %s", (method, path) => {
  it("answers 401 without a session and saves nothing", async () => {
    const response = await send(method, path)

    expect(response.status).toBe(401)
    expect(apiErrorSchema.parse(await response.json()).code).toBe(
      "unauthenticated"
    )
    expect(waitlist).toEqual([])
  })
})
