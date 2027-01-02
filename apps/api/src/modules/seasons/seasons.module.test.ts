import { Global, Module } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import type { NestExpressApplication } from "@nestjs/platform-express"
import { Test } from "@nestjs/testing"
import {
  seasonClosingPreviewSchema,
  seasonListSchema,
  seasonRankingSchema,
  seasonSchema,
} from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { DATABASE } from "../../db/database.js"
import { DomainErrorFilter } from "../../http/domain-error.filter.js"
import { AUTHENTICATE_REQUEST } from "../../kernel/authenticate-request.js"
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
} from "../../kernel/domain-error.js"
import { AUTHORIZE_GROUP_MEMBER } from "../../kernel/group-access.js"
import { hasMinimumRole, type GroupRole } from "../../kernel/group-role.js"
import { IMAGE_STORE } from "../../kernel/image-store.js"
import { READ_SNAPSHOT } from "../../kernel/read-snapshot.js"
import { TRANSACTION_RUNNER } from "../../kernel/transaction-runner.js"
import { UnexpectedErrorFilter } from "../../unexpected-error.filter.js"
import { CloseSeason } from "./application/close-season.js"
import {
  GetSeasonRanking,
  type SeasonRankingView,
} from "./application/get-season-ranking.js"
import { ListSeasons } from "./application/list-seasons.js"
import {
  PreviewSeasonClosing,
  type SeasonClosingPreviewView,
} from "./application/preview-season-closing.js"
import { SEASON_READER } from "./application/ports/season-reader.js"
import type { SeasonStanding } from "./application/season-line.js"
import { SEASON_ELIGIBILITY } from "./domain/season-eligibility.js"
import {
  SeasonAlreadyClosedError,
  SeasonWithoutSessionsError,
  SeasonsBusyError,
  SessionInProgressError,
} from "./domain/season-errors.js"
import type { Season } from "./domain/season.js"
import { SEASON_ERROR_RESPONSES } from "./presentation/season-error-responses.js"
import { SeasonStandingsController } from "./presentation/season-standings.controller.js"
import { SeasonsModule } from "./seasons.module.js"
import { standingsProviders } from "./standings-providers.js"

const ROLES: Record<string, GroupRole> = {
  olga: "owner",
  ana: "admin",
  mila: "moderator",
  pedro: "player",
}

const SEASON_ID = "0199a0a0-0000-7000-8000-000000000001"
const PLAYER_ID = "0199a0a0-0000-7000-8000-000000000002"

const SEASON: Season = {
  ...{ id: SEASON_ID, name: "2026", startsOn: "2026-01-10", endsOn: null },
  ...{ status: "open", closedSessions: 3 },
}

const STANDING: SeasonStanding = {
  ...{ playerId: PLAYER_ID, position: 1, points: 4, matches: 2 },
  ...{ wins: 1, draws: 1, losses: 0, goals: 2, assists: 1 },
  player: {
    ...{ id: PLAYER_ID, userId: "pedro", name: "Pedro", nickname: null },
    ...{ avatarKey: "p.webp", position: "outfield", type: "regular" },
    ...{ status: "active", elo: 1200 },
  },
}

const RANKING: SeasonRankingView = { standings: [STANDING], championIds: null }

const PREVIEW: SeasonClosingPreviewView = {
  champions: [STANDING],
  topScorers: [{ player: STANDING.player, goals: 2 }],
  ...{ sessions: 3, matches: 9, goals: 20, movingSessions: 1 },
  ...{ suggestedName: "2027", blockedBy: null },
}

/** Each use case keeps what it was asked and answers, or fails with `failure`. */
let asked: unknown[]
let failure: Error | null

function answering(answer: unknown) {
  return {
    execute: async (input: unknown) => {
      asked.push(input)
      if (failure) throw failure
      return answer
    },
  }
}

let app: NestExpressApplication
let url: string

beforeAll(async () => {
  const shared = [
    { provide: DATABASE, useValue: null },
    { provide: TRANSACTION_RUNNER, useValue: null },
    { provide: READ_SNAPSHOT, useValue: null },
    {
      provide: IMAGE_STORE,
      useValue: { urlOf: (key: string) => `https://api.test/uploads/${key}` },
    },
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
    {
      provide: AUTHORIZE_GROUP_MEMBER,
      useValue: {
        execute: async (input: {
          slug: string
          userId: string
          minimumRole: GroupRole
        }) => {
          const role = ROLES[input.userId]
          if (!role || input.slug !== "racha") throw new NotFoundError()
          if (!hasMinimumRole(role, input.minimumRole)) {
            throw new ForbiddenError()
          }
          return { groupId: "id-of-racha", slug: "racha", memberId: "m", role }
        },
      },
    },
  ]

  @Global()
  @Module({ providers: shared, exports: shared.map(({ provide }) => provide) })
  class SharedModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [SharedModule, SeasonsModule],
    controllers: [SeasonStandingsController],
    providers: [
      ...standingsProviders,
      { provide: SEASON_READER, useValue: null },
      { provide: SEASON_ELIGIBILITY, useValue: null },
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      {
        provide: APP_FILTER,
        useFactory: () => new DomainErrorFilter(SEASON_ERROR_RESPONSES),
      },
    ],
  })
    .overrideProvider(ListSeasons)
    .useValue(answering([SEASON]))
    .overrideProvider(GetSeasonRanking)
    .useValue(answering(RANKING))
    .overrideProvider(PreviewSeasonClosing)
    .useValue(answering(PREVIEW))
    .overrideProvider(CloseSeason)
    .useValue(answering(SEASON))
    .compile()
  app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: false,
  })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

beforeEach(() => {
  asked = []
  failure = null
})

afterAll(async () => {
  await app.close()
})

interface Sent {
  readonly slug?: string
  readonly body?: unknown
}

async function send(
  account: string | null,
  method: string,
  path: string,
  { slug = "racha", body }: Sent = {}
) {
  const response = await fetch(`${url}/groups/${slug}/seasons${path}`, {
    method,
    headers: {
      ...(account && { cookie: account }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  return { status: response.status, body: await response.json() }
}

const list = (account: string | null, sent?: Sent) =>
  send(account, "GET", "", sent)
const rank = (account: string | null, sent?: Sent) =>
  send(account, "GET", `/${SEASON_ID}/ranking`, sent)
const preview = (account: string | null, sent?: Sent) =>
  send(account, "GET", `/${SEASON_ID}/closing-preview`, sent)
const close = (account: string | null, sent?: Sent) =>
  send(account, "POST", `/${SEASON_ID}/close`, {
    body: { nextName: "2027" },
    ...sent,
  })

describe("roles (RN-001, RN-002)", () => {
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
      expect((await list(account)).status).toBe(reads)
      expect((await rank(account)).status).toBe(reads)
      asked = []
      expect((await preview(account)).status).toBe(closes)
      expect((await close(account)).status).toBe(closes)
      expect(asked).toHaveLength(closes === 200 ? 2 : 0)
    }
  )

  it("answers 404 to everyone in the other groups", async () => {
    for (const request of [list, rank, preview, close]) {
      expect((await request("olga", { slug: "other" })).status).toBe(404)
    }
    expect(asked).toEqual([])
  })
})

describe("answers", () => {
  it("lists the seasons", async () => {
    const { body } = await list("pedro")

    expect(seasonListSchema.parse(body)).toEqual(body)
    expect(body).toEqual({ seasons: [SEASON] })
    expect(asked).toEqual(["id-of-racha"])
  })

  it("ranks the players, with the rate, the photo and who is asking", async () => {
    const { body } = await rank("pedro")

    expect(seasonRankingSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({
      standings: [
        {
          ...{ position: 1, points: 4, matches: 2, pointsRate: 4 / 6 },
          player: {
            position: "outfield",
            avatarUrl: "https://api.test/uploads/p.webp",
            isMe: true,
          },
        },
      ],
      champions: null,
    })
    expect((await rank("ana")).body).toMatchObject({
      standings: [{ player: { isMe: false } }],
    })
  })

  it("asks for the guests only when told to (RN-037)", async () => {
    await rank("pedro")
    await send("pedro", "GET", `/${SEASON_ID}/ranking?includeGuests=true`)

    const ref = { groupId: "id-of-racha", seasonId: SEASON_ID }
    expect(asked).toEqual([
      { ...ref, includeGuests: false },
      { ...ref, includeGuests: true },
    ])
  })

  it("previews the closing", async () => {
    const { body } = await preview("ana")

    expect(seasonClosingPreviewSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({
      champions: [{ points: 4 }],
      topScorers: [{ player: { id: PLAYER_ID }, goals: 2 }],
      ...{ goals: 20, movingSessions: 1, suggestedName: "2027" },
    })
  })

  it("closes with the clean name and answers the next season", async () => {
    const { status, body } = await close("ana", {
      body: { nextName: "  Verão " },
    })

    expect(status).toBe(200)
    expect(seasonSchema.parse(body)).toEqual(body)
    expect(asked).toEqual([
      { groupId: "id-of-racha", seasonId: SEASON_ID, nextName: "Verão" },
    ])
  })
})

describe("refusals", () => {
  it.each([{}, { nextName: "\u200b" }, { nextName: "a".repeat(41) }])(
    "refuses the name in %j, in its field",
    async (body) => {
      const answer = await close("ana", { body })

      expect(answer.status).toBe(400)
      expect(answer.body).toMatchObject({
        code: "validation_failed",
        details: { fields: { nextName: [expect.any(String)] } },
      })
      expect(asked).toEqual([])
    }
  )

  it("answers 404 to an id that cannot exist", async () => {
    expect((await send("ana", "GET", "/1/ranking")).status).toBe(404)
    expect((await send("ana", "GET", "/1/closing-preview")).status).toBe(404)
  })

  it.each([
    [
      new SeasonAlreadyClosedError(),
      409,
      "season_already_closed",
      "Esta temporada já foi encerrada.",
    ],
    [
      new SessionInProgressError(),
      409,
      "session_in_progress",
      "Tem um jogo rolando agora.",
    ],
    [
      new SeasonWithoutSessionsError(),
      409,
      "season_without_sessions",
      "Esta temporada ainda não tem jogo encerrado.",
    ],
    [
      new SeasonsBusyError(),
      503,
      "seasons_busy",
      "Muita coisa mudando na temporada agora. Tenta de novo.",
    ],
  ])("answers %o with %i", async (error, status, code, message) => {
    failure = error

    expect(await close("ana")).toEqual({ status, body: { code, message } })
  })
})
