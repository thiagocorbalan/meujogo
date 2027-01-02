import type { INestApplication } from "@nestjs/common"
import { Test } from "@nestjs/testing"
import type { AddressInfo } from "node:net"
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"
import { AppModule } from "../../app.module.js"
import { AUTHENTICATE_REQUEST } from "../../kernel/authenticate-request.js"
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
} from "../../kernel/domain-error.js"
import { AUTHORIZE_GROUP_MEMBER } from "../../kernel/group-access.js"
import { hasMinimumRole, type GroupRole } from "../../kernel/group-role.js"
import { CloseSeason } from "./application/close-season.js"
import { GetSeasonRanking } from "./application/get-season-ranking.js"
import { ListSeasons } from "./application/list-seasons.js"
import { PreviewSeasonClosing } from "./application/preview-season-closing.js"

// The module validates the environment while it is being imported.
vi.hoisted(() => {
  const env = {
    NODE_ENV: "development",
    DATABASE_URL: "postgres://test:test@127.0.0.1:1/test",
    BETTER_AUTH_SECRET: "test-only-secret-0123456789-abcdefghij",
    BETTER_AUTH_URL: "http://localhost:5000",
    WEB_ORIGIN: "http://localhost:8080",
  }
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
})

const ROLES: Record<string, GroupRole> = {
  olga: "owner",
  ana: "admin",
  mila: "moderator",
  pedro: "player",
}

const SEASON_PATH = "/0199a0a0-0000-7000-8000-000000000001"

let app: INestApplication
let url: string
let executed: string[]

const answering = (name: string, answer: unknown) => ({
  execute: async () => {
    executed.push(name)
    return answer
  },
})

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AUTHENTICATE_REQUEST)
    .useValue({
      execute: async (headers: Headers) => {
        const id = headers.get("cookie")
        if (!id) throw new UnauthenticatedError()
        return { id, name: null, email: `${id}@example.com`, image: null }
      },
    })
    .overrideProvider(AUTHORIZE_GROUP_MEMBER)
    .useValue({
      execute: async (input: {
        slug: string
        userId: string
        minimumRole: GroupRole
      }) => {
        const role = ROLES[input.userId]
        if (!role || input.slug !== "racha") throw new NotFoundError()
        if (!hasMinimumRole(role, input.minimumRole)) throw new ForbiddenError()
        return { groupId: "racha", slug: "racha", memberId: "m", role }
      },
    })
    .overrideProvider(ListSeasons)
    .useValue(answering("list", []))
    .overrideProvider(GetSeasonRanking)
    .useValue(answering("ranking", { standings: [], championIds: null }))
    .overrideProvider(PreviewSeasonClosing)
    .useValue(answering("preview", { champions: [], topScorers: [] }))
    .overrideProvider(CloseSeason)
    .useValue(answering("close", {}))
    .compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

beforeEach(() => {
  executed = []
})

afterAll(async () => {
  await app?.close()
  vi.unstubAllEnvs()
})

async function statusesOf(account: string | null, slug = "racha") {
  const send = async (method: string, path: string, body?: string) => {
    const response = await fetch(`${url}/groups/${slug}/seasons${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(account && { cookie: account }),
      },
      ...(body && { body }),
    })
    return response.status
  }
  return {
    list: await send("GET", ""),
    ranking: await send("GET", `${SEASON_PATH}/ranking`),
    preview: await send("GET", `${SEASON_PATH}/closing-preview`),
    close: await send("POST", `${SEASON_PATH}/close`, '{"nextName":"2027"}'),
  }
}

describe("roles in the seasons (RN-001, RN-002)", () => {
  it.each([
    [null, 401, 401],
    ["stranger", 404, 404],
    ["pedro", 200, 403],
    ["mila", 200, 403],
    ["ana", 200, 200],
    ["olga", 200, 200],
  ])(
    "%s reads with %i, and previews and closes with %i",
    async (account, reads, closes) => {
      expect(await statusesOf(account)).toEqual({
        ...{ list: reads, ranking: reads },
        ...{ preview: closes, close: closes },
      })
      expect(executed).toEqual([
        ...(reads === 200 ? ["list", "ranking"] : []),
        ...(closes === 200 ? ["preview", "close"] : []),
      ])
    }
  )

  it("answers 404 in the other groups, even to an owner", async () => {
    expect(await statusesOf("olga", "other")).toEqual({
      ...{ list: 404, ranking: 404, preview: 404, close: 404 },
    })
    expect(executed).toEqual([])
  })
})
