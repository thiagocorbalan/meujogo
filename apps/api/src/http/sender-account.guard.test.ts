import { Controller, Post, type INestApplication } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { SENDER_ACCOUNT_HEADER } from "@meujogo/shared"
import { request } from "node:http"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { AUTHENTICATE_REQUEST } from "../kernel/authenticate-request.js"
import { NotFoundError, UnauthenticatedError } from "../kernel/domain-error.js"
import { AUTHORIZE_GROUP_MEMBER } from "../kernel/group-access.js"
import { UnexpectedErrorFilter } from "../unexpected-error.filter.js"
import { DomainErrorFilter } from "./domain-error.filter.js"
import { RequireGroupRole } from "./require-group-role.decorator.js"
import { RequireSenderWithGroupRole } from "./require-sender-with-group-role.decorator.js"

let reached: string[]

@Controller("groups/:slug")
class GoalsController {
  @Post("goals")
  @RequireSenderWithGroupRole("moderator")
  score() {
    reached.push("route")
    return { ok: true }
  }
}

@Controller("members/:slug")
@RequireGroupRole("player")
class RoleBeforeSenderController {
  @Post("goals")
  @RequireSenderWithGroupRole("moderator")
  score() {
    reached.push("route")
  }
}

let app: INestApplication
let port: number

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    controllers: [GoalsController, RoleBeforeSenderController],
    providers: [
      {
        provide: AUTHENTICATE_REQUEST,
        useValue: {
          execute: async (headers: Headers) => {
            const id = headers.get("cookie")
            if (!id) throw new UnauthenticatedError()
            return { id }
          },
        },
      },
      {
        provide: AUTHORIZE_GROUP_MEMBER,
        useValue: {
          execute: async ({ slug, minimumRole }: Record<string, string>) => {
            reached.push(`${minimumRole} of ${slug}`)
            if (slug === "unknown") throw new NotFoundError()
            return { groupId: slug, slug }
          },
        },
      },
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      { provide: APP_FILTER, useFactory: () => new DomainErrorFilter() },
    ],
  }).compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  port = (app.getHttpServer().address() as AddressInfo).port
})

afterAll(() => app.close())

beforeEach(() => {
  reached = []
})

/** `fetch` joins a repeated header into one line, which is not what a client may send. */
function post(
  senders: string | string[] | undefined,
  { path = "/groups/racha/goals", account = "mila" } = {}
): Promise<{ status: number | undefined; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const headers = {
      ...(account && { cookie: account }),
      ...(senders !== undefined && { [SENDER_ACCOUNT_HEADER]: senders }),
    }
    const options = { host: "127.0.0.1", port, path, method: "POST", headers }
    request(options, (response) => {
      let text = ""
      response.on("data", (chunk) => (text += String(chunk)))
      response.on("end", () =>
        resolve({ status: response.statusCode, body: JSON.parse(text) })
      )
    })
      .on("error", reject)
      .end()
  })
}

describe("RequireSenderWithGroupRole", () => {
  it("lets in the account that marked it, and then asks for its role", async () => {
    expect((await post("mila")).status).toBe(201)
    expect(reached).toEqual(["moderator of racha", "route"])
  })

  it.each(["ana", "MILA"])(
    "refuses %o before it reads the group, and says nothing about either account",
    async (sender) => {
      const refused = await post(sender)

      expect(refused).toEqual({
        status: 409,
        body: {
          code: "sender_changed",
          message:
            "Isso foi marcado com outra conta. Entre com ela para enviar.",
        },
      })
      expect(await post(sender, { path: "/groups/unknown/goals" })).toEqual(
        refused
      )
      expect(reached).toEqual([])
    }
  )

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["blank", "  "],
    ["repeated", ["mila", "mila"]],
    ["repeated in one line", "mila, mila"],
  ])("refuses a header that is %s", async (_, senders) => {
    const { status, body } = await post(senders)

    expect(status).toBe(400)
    expect(body).toMatchObject({
      code: "validation_failed",
      details: { fields: { [SENDER_ACCOUNT_HEADER]: [expect.any(String)] } },
    })
    expect(reached).toEqual([])
  })

  it.each([undefined, "", "mila"])(
    "asks for a session first, whatever the header says (%o)",
    async (senders) => {
      expect((await post(senders, { account: "" })).status).toBe(401)
      expect(reached).toEqual([])
    }
  )

  it("does not run a route that reads the role before the sender", async () => {
    const path = "/members/racha/goals"

    expect((await post("mila", { path })).status).toBe(500)
    expect(reached).toEqual(["moderator of racha"])
  })
})
