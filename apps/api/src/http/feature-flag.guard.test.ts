import {
  Controller,
  Get,
  UseGuards,
  type INestApplication,
} from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import type { AddressInfo } from "node:net"
import type { FeatureFlagKey } from "@meujogo/shared"
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest"
import { AUTHENTICATE_REQUEST } from "../kernel/authenticate-request.js"
import { ForbiddenError, UnauthenticatedError } from "../kernel/domain-error.js"
import { FEATURE_FLAGS } from "../kernel/feature-flags.js"
import { AUTHORIZE_GROUP_MEMBER } from "../kernel/group-access.js"
import type { GroupRole } from "../kernel/group-role.js"
import { UnexpectedErrorFilter } from "../unexpected-error.filter.js"
import { DomainErrorFilter } from "./domain-error.filter.js"
import { FeatureFlagGuard } from "./feature-flag.guard.js"
import { RequireFlag } from "./require-flag.decorator.js"
import { RequireGroupRole } from "./require-group-role.decorator.js"

const NEW_DRAW = "new_draw" as never
const NEW_RANKING = "new_ranking" as never

let executed: string[]

@Controller("groups/:slug")
class DrawController {
  @Get("draw")
  @RequireFlag(NEW_DRAW)
  @RequireGroupRole("player")
  draw() {
    executed.push("draw")
    return { ok: true }
  }

  @Get("draw/settings")
  @RequireFlag(NEW_DRAW)
  @RequireGroupRole("admin")
  settings() {
    executed.push("settings")
    return { ok: true }
  }

  @Get("without-role")
  @RequireFlag(NEW_DRAW)
  withoutRole() {
    executed.push("without-role")
  }

  @Get("wrong-order")
  @RequireGroupRole("player")
  @RequireFlag(NEW_DRAW)
  wrongOrder() {
    executed.push("wrong-order")
  }

  @Get("without-key")
  @UseGuards(FeatureFlagGuard)
  @RequireGroupRole("player")
  withoutKey() {
    executed.push("without-key")
  }
}

@Controller("groups/:slug/ranking")
@RequireGroupRole("player")
class RankingController {
  @Get()
  @RequireFlag(NEW_RANKING)
  ranking() {
    executed.push("ranking")
    return { ok: true }
  }
}

@Controller("rounds/:slug")
@RequireFlag(NEW_RANKING)
@RequireGroupRole("player")
class RoundsController {
  @Get()
  rounds() {
    executed.push("rounds")
    return { ok: true }
  }

  @Get("draw")
  @RequireFlag(NEW_DRAW)
  draw() {
    executed.push("rounds draw")
    return { ok: true }
  }
}

let enabled: string[]
let asked: string[]
let app: INestApplication
let url: string

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    controllers: [DrawController, RankingController, RoundsController],
    providers: [
      {
        provide: AUTHENTICATE_REQUEST,
        useValue: {
          execute: async (headers: Headers) => {
            if (!headers.has("cookie")) throw new UnauthenticatedError()
            return { id: "user_1", name: null, email: "a@b.co", image: null }
          },
        },
      },
      {
        provide: AUTHORIZE_GROUP_MEMBER,
        useValue: {
          execute: async (input: { slug: string; minimumRole: GroupRole }) => {
            if (input.minimumRole !== "player") throw new ForbiddenError()
            return { groupId: `id-of-${input.slug}`, slug: input.slug }
          },
        },
      },
      {
        provide: FEATURE_FLAGS,
        useValue: {
          isEnabled: async (key: string, groupId: string) => {
            asked.push(`${key} of ${groupId}`)
            return enabled.includes(key)
          },
        },
      },
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      { provide: APP_FILTER, useFactory: () => new DomainErrorFilter() },
    ],
  }).compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

afterAll(async () => {
  await app.close()
})

beforeEach(() => {
  executed = []
  asked = []
  enabled = []
})

async function get(
  path: string,
  headers: Record<string, string> = { cookie: "a=b" }
) {
  const response = await fetch(`${url}${path}`, { headers })
  const received = new Map(response.headers)
  received.delete("date")
  return {
    status: response.status,
    headers: received,
    text: await response.text(),
  }
}

describe("RequireFlag (RN-201)", () => {
  it("runs the route when the flag is on for the group", async () => {
    enabled = ["new_draw"]

    expect((await get("/groups/racha/draw")).status).toBe(200)
    expect(executed).toEqual(["draw"])
    expect(asked).toEqual(["new_draw of id-of-racha"])
  })

  it("answers like a route that does not exist when the flag is off", async () => {
    enabled = ["another"]

    const refused = await get("/groups/racha/draw")

    expect(refused.status).toBe(404)
    expect(refused).toEqual(await get("/groups/racha/nothing-here"))
    expect(executed).toEqual([])
  })

  it("comes after the session and the role", async () => {
    enabled = ["new_draw"]

    expect((await get("/groups/racha/draw", {})).status).toBe(401)
    expect((await get("/groups/racha/draw/settings")).status).toBe(403)
    expect(asked).toEqual([])
    expect(executed).toEqual([])
  })

  it.each(["without-role", "wrong-order", "without-key"])(
    "does not run the misconfigured route %s",
    async (path) => {
      enabled = ["new_draw"]

      expect((await get(`/groups/racha/${path}`)).status).toBe(500)
      expect(executed).toEqual([])
    }
  )

  it("works under the role of the controller", async () => {
    expect((await get("/groups/racha/ranking")).status).toBe(404)

    enabled = ["new_ranking"]
    expect((await get("/groups/racha/ranking")).status).toBe(200)
  })

  it("asks for the flag of the controller and the one of the route", async () => {
    enabled = ["new_ranking"]
    expect((await get("/rounds/racha")).status).toBe(200)
    expect((await get("/rounds/racha/draw")).status).toBe(404)

    enabled = ["new_draw"]
    expect((await get("/rounds/racha/draw")).status).toBe(404)

    enabled = ["new_draw", "new_ranking"]
    expect((await get("/rounds/racha/draw")).status).toBe(200)
    expect(executed).toEqual(["rounds", "rounds draw"])
  })

  it("has the keys of the code as the type of the key", () => {
    type Key = Parameters<typeof RequireFlag>[0]

    expectTypeOf<Key>().toEqualTypeOf<FeatureFlagKey>()
    expectTypeOf<"not_in_the_list">().not.toExtend<Key>()
  })
})
