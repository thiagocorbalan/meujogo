import { Global, Module } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import type { NestExpressApplication } from "@nestjs/platform-express"
import { Test } from "@nestjs/testing"
import {
  hallOfFameSchema,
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
import {
  CHAMPION_PHOTO_URLS,
  type ChampionPhoto,
} from "../../kernel/champion-photo-urls.js"
import { IMAGE_STORE } from "../../kernel/image-store.js"
import { READ_SNAPSHOT } from "../../kernel/read-snapshot.js"
import { TRANSACTION_RUNNER } from "../../kernel/transaction-runner.js"
import { UnexpectedErrorFilter } from "../../unexpected-error.filter.js"
import { CloseSeason } from "./application/close-season.js"
import {
  GetHallOfFame,
  type HallOfFameView,
} from "./application/get-hall-of-fame.js"
import {
  GetSeasonRanking,
  type SeasonRankingView,
} from "./application/get-season-ranking.js"
import { ListSeasons } from "./application/list-seasons.js"
import {
  PreviewSeasonClosing,
  type SeasonClosingPreviewView,
} from "./application/preview-season-closing.js"
import type { SeasonStanding } from "./application/season-line.js"
import {
  SeasonAlreadyClosedError,
  SeasonWithoutSessionsError,
  SeasonsBusyError,
  SessionInProgressError,
} from "./domain/season-errors.js"
import type { Season } from "./domain/season.js"
import { SEASON_ERROR_RESPONSES } from "./presentation/season-error-responses.js"
import { SeasonsModule } from "./seasons.module.js"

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

const SESSION_ID = "0199a0a0-0000-7000-8000-000000000003"
const TEAM = {
  ...{ id: "0199a0a0-0000-7000-8000-000000000004", name: "Time Azul" },
  ...{ colorName: "Azul", colorHex: "#0000FF" },
}

const HALL: HallOfFameView = {
  season: SEASON,
  seasonChampions: [STANDING.player],
  sessions: [
    {
      ...{ id: SESSION_ID, startsAt: new Date("2026-07-15T22:00:00Z") },
      championPhotoKey: "secret.webp",
      champions: [
        {
          team: { ...TEAM, sessionId: SESSION_ID },
          players: [
            STANDING.player,
            {
              ...{ ...STANDING.player, userId: null, avatarKey: null },
              ...{ name: "Jogador removido", status: "inactive" },
            },
          ],
        },
      ],
    },
  ],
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
      provide: CHAMPION_PHOTO_URLS,
      useValue: {
        urlOf: ({ slug, sessionId }: ChampionPhoto) =>
          `https://api.test/${slug}/${sessionId}/photo`,
      },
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
    providers: [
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
    .overrideProvider(GetHallOfFame)
    .useValue(answering(HALL))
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
  return request(account, method, `/groups/${slug}/seasons${path}`, body)
}

async function request(
  account: string | null,
  method: string,
  path: string,
  body?: unknown
) {
  const response = await fetch(`${url}${path}`, {
    method,
    headers: {
      ...(account && { cookie: account }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  return { status: response.status, body: await response.json() }
}

const hall = (account: string | null, query = "", slug = "racha") =>
  request(account, "GET", `/groups/${slug}/hall-of-fame${query}`)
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

describe("the Hall of Fame (UC-24)", () => {
  it("answers the champions, with who was removed by that name and without a photo (RN-235)", async () => {
    const { status, body } = await hall("pedro")

    expect(status).toBe(200)
    expect(hallOfFameSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({
      season: { id: SEASON_ID },
      seasonChampions: [{ player: { id: PLAYER_ID, isMe: true }, value: 1 }],
      sessions: [
        {
          ...{ id: SESSION_ID, startsAt: "2026-07-15T22:00:00.000Z" },
          championPhotoUrl: `https://api.test/racha/${SESSION_ID}/photo`,
          champions: [
            {
              team: TEAM,
              players: [
                { name: "Pedro" },
                { name: "Jogador removido", avatarUrl: null, isMe: false },
              ],
            },
          ],
        },
      ],
    })
    expect(JSON.stringify(body)).not.toContain("secret")
  })

  it("asks for the season of the address, or for none", async () => {
    await hall("pedro")
    await hall("pedro", `?season=${SEASON_ID}`)

    expect(asked).toEqual([
      { groupId: "id-of-racha", seasonId: undefined },
      { groupId: "id-of-racha", seasonId: SEASON_ID },
    ])
  })

  it.each([
    [null, "racha", "", 401],
    ["stranger", "racha", "", 404],
    ["pedro", "other", "", 404],
    ["pedro", "racha", "?season=2026", 400],
  ])(
    "answers %s in %s, asking for %j, with %i",
    async (account, slug, query, status) => {
      expect((await hall(account, query, slug)).status).toBe(status)
      expect(asked).toEqual([])
    }
  )

  it("answers 404 to a season that is not of the group", async () => {
    failure = new NotFoundError()

    expect((await hall("pedro", `?season=${SEASON_ID}`)).status).toBe(404)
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
