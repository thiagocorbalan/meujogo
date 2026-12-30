import { Global, Module, type INestApplication } from "@nestjs/common"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { ThrottlerModule } from "@nestjs/throttler"
import {
  apiErrorSchema,
  playerListSchema,
  playerPhotoSchema,
  playerSchema,
  playerWithAttributesListSchema,
  playerWithAttributesSchema,
} from "@meujogo/shared"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DATABASE } from "../../db/database.js"
import { ADMIN_THROTTLERS } from "../../http/admin-throttler.guard.js"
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
import { OPEN_GAMES } from "../../kernel/open-games.js"
import {
  PLAYER_GAMES,
  type PlayerGoalChange,
  type PlayerStatusChange,
} from "../../kernel/player-games.js"
import { TRANSACTION_RUNNER } from "../../kernel/transaction-runner.js"
import { UnexpectedErrorFilter } from "../../unexpected-error.filter.js"
import {
  PLAYER_REPOSITORY,
  type PlayerRef,
  type PlayerRepository,
} from "./application/ports/player-repository.js"
import { PlayerHasHistoryError } from "./domain/player-errors.js"
import type {
  GoalkeeperMode,
  NewPlayer,
  Player,
  PlayerChanges,
  PlayerRating,
  PlayerStatus,
} from "./domain/player.js"
import { newPlayer, requireNotRemoved } from "./domain/player.js"
import { PlayersModule } from "./players.module.js"
import { PLAYER_ERROR_RESPONSES } from "./presentation/player-error-responses.js"

const ROLES: Record<string, GroupRole> = {
  olga: "owner",
  ana: "admin",
  mila: "moderator",
  pedro: "player",
}

const UNKNOWN_ID = "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4e"

const FIRST_ID = "3f0c2b1e-8a4d-4c6f-9b7e-000000000000"

const ATTRIBUTES = ["skill", "fieldPosition", "pace", "attributesRatedAt"]

type Row = Player & { groupId: string }

class InMemoryPlayers implements PlayerRepository {
  rows: Row[] = []
  withHistory = new Set<string>()
  goalkeeperMode: GoalkeeperMode = "fixed"

  async findInitialElo() {
    return 1350
  }

  async findGoalkeeperMode() {
    return this.goalkeeperMode
  }

  async create(groupId: string, players: readonly NewPlayer[]) {
    const created = players.map((player, index) => ({
      ...player,
      groupId,
      id: `3f0c2b1e-8a4d-4c6f-9b7e-${String(this.rows.length + index).padStart(12, "0")}`,
      userId: null,
      avatarKey: null,
      removedAt: null,
    }))
    this.rows.push(...created)
    return created
  }

  async list(filter: { groupId: string; status?: PlayerStatus }) {
    return this.rows.filter(
      ({ groupId, status }) =>
        groupId === filter.groupId &&
        (!filter.status || status === filter.status)
    )
  }

  async find(ref: PlayerRef) {
    return (
      this.rows.find(
        ({ groupId, id }) => groupId === ref.groupId && id === ref.playerId
      ) ?? null
    )
  }

  async update(ref: PlayerRef, changes: PlayerChanges) {
    const row = await this.find(ref)
    if (!row) return null
    requireNotRemoved(row)
    const previous = { ...row }
    return { previous, current: Object.assign(row, changes) }
  }

  async rate(
    groupId: string,
    ratings: readonly PlayerRating[],
    attributesRatedAt: Date
  ) {
    const found = await Promise.all(
      ratings.map(({ playerId }) => this.find({ groupId, playerId }))
    )
    const rows = found.filter((row) => row !== null)
    if (rows.length < ratings.length) return null
    rows.forEach(requireNotRemoved)
    return rows.map((row, index) => {
      const { skill, fieldPosition, pace } = ratings[index] as PlayerRating
      return Object.assign(row, {
        skill,
        fieldPosition,
        pace,
        attributesRatedAt,
      })
    })
  }

  async updateOwn(
    owner: { groupId: string; userId: string },
    changes: PlayerChanges
  ) {
    const row = this.rows.find(
      ({ groupId, userId }) =>
        groupId === owner.groupId && userId === owner.userId
    )
    const changed = Object.entries(changes).filter(
      ([, value]) => value !== undefined
    )
    if (!row) return null
    const previous = { ...row }
    const current = Object.assign(row, Object.fromEntries(changed))
    return { previous, current }
  }

  async replaceAvatar(ref: PlayerRef, avatarKey: string) {
    const row = await this.find(ref)
    if (!row) return null
    requireNotRemoved(row)
    const previousKey = row.avatarKey
    Object.assign(row, { avatarKey })
    return { previousKey }
  }

  async delete(ref: PlayerRef) {
    const row = await this.find(ref)
    if (!row) return null
    if (this.withHistory.has(row.id)) throw new PlayerHasHistoryError()
    this.rows = this.rows.filter((other) => other !== row)
    return { avatarKey: row.avatarKey }
  }
}

const inTransaction = <Result>(work: () => Promise<Result>) => work()

let players: InMemoryPlayers
let changes: (PlayerStatusChange | PlayerGoalChange)[]
/** The group of each time that the open games were told. */
let told: string[]
let images: Set<string>
let app: INestApplication
let url: string

beforeEach(async () => {
  players = new InMemoryPlayers()
  changes = []
  told = []
  images = new Set()
  const shared = [
    { provide: DATABASE, useValue: null },
    { provide: TRANSACTION_RUNNER, useValue: { run: inTransaction } },
    {
      provide: PLAYER_GAMES,
      useValue: {
        statusChanged: async (change: PlayerStatusChange) => {
          changes.push(change)
          return false
        },
        moveToGoal: async (change: PlayerGoalChange) => {
          changes.push(change)
          return false
        },
      },
    },
    {
      provide: OPEN_GAMES,
      useValue: { playersChanged: (groupId: string) => told.push(groupId) },
    },
    {
      provide: IMAGE_STORE,
      useValue: {
        save: async () => {
          const key = `photo-${images.size}.webp`
          images.add(key)
          return key
        },
        delete: async (key: string) => void images.delete(key),
        urlOf: (key: string) => `https://api.test/uploads/${key}`,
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
          if (!role) throw new NotFoundError()
          if (!hasMinimumRole(role, input.minimumRole)) {
            throw new ForbiddenError()
          }
          return {
            groupId: input.slug,
            slug: input.slug,
            memberId: "member_1",
            role,
          }
        },
      },
    },
  ]

  @Global()
  @Module({ providers: shared, exports: shared.map(({ provide }) => provide) })
  class SharedModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [
      ThrottlerModule.forRoot(ADMIN_THROTTLERS),
      SharedModule,
      PlayersModule,
    ],
    providers: [
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      {
        provide: APP_FILTER,
        useFactory: () => new DomainErrorFilter(PLAYER_ERROR_RESPONSES),
      },
    ],
  })
    .overrideProvider(PLAYER_REPOSITORY)
    .useValue(players)
    .compile()
  app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
})

afterEach(async () => {
  await app.close()
})

async function send(
  account: string | null,
  method: string,
  path: string,
  body?: unknown,
  slug = "racha"
) {
  const isForm = body instanceof FormData
  const response = await fetch(`${url}/groups/${slug}/players${path}`, {
    method,
    headers: {
      ...(account && { cookie: account }),
      ...(body !== undefined && !isForm
        ? { "Content-Type": "application/json" }
        : {}),
    },
    ...(body !== undefined && { body: isForm ? body : JSON.stringify(body) }),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

function photo() {
  const form = new FormData()
  form.append("file", new File([new Uint8Array([1])], "a.jpg"))
  return form
}

async function register(name: string, extra: Partial<Row> = {}) {
  const { body } = await send("ana", "POST", "", { name })
  const row = players.rows.find(({ id }) => id === body.id)
  return Object.assign(row as Row, extra)
}

describe("maximum lengths (RN-151)", () => {
  const MAX_NAME = "🔥".repeat(60)
  const MAX_NICKNAME = "🔥".repeat(30)
  const LONG_NAME = "a".repeat(61)
  const LONG_NICKNAME = "🔥".repeat(31)
  const NAME_ERROR = ["O nome tem no máximo 60 caracteres."]
  const NICKNAME_ERROR = ["O apelido tem no máximo 30 caracteres."]

  it.each([
    ["POST", "", { name: LONG_NAME }, { name: NAME_ERROR }],
    [
      "POST",
      "",
      { name: "Guga", nickname: LONG_NICKNAME },
      { nickname: NICKNAME_ERROR },
    ],
    [
      "POST",
      "/batch",
      { names: ["Guga", "", LONG_NAME] },
      { "names.2": NAME_ERROR },
    ],
    ["PATCH", "/:id", { name: LONG_NAME }, { name: NAME_ERROR }],
    [
      "PATCH",
      "/:id",
      { nickname: LONG_NICKNAME },
      { nickname: NICKNAME_ERROR },
    ],
    ["PATCH", "/me", { nickname: LONG_NICKNAME }, { nickname: NICKNAME_ERROR }],
    [
      "PATCH",
      "/me",
      { name: LONG_NAME, nickname: "Aninha" },
      { name: NAME_ERROR },
    ],
    [
      "PATCH",
      "/me",
      { name: " ", nickname: "Aninha" },
      { name: ["Dá um nome para o jogador."] },
    ],
  ])(
    "%s %s answers 400 to %j and saves nothing",
    async (method, path, body, fields) => {
      const { id } = await register("Ana", { userId: "ana" })
      const before = structuredClone(players.rows)

      const answer = await send("ana", method, path.replace(":id", id), body)

      expect(answer).toMatchObject({
        status: 400,
        body: { code: "validation_failed" },
      })
      expect(answer.body.details.fields).toEqual(fields)
      expect(players.rows).toEqual(before)
    }
  )

  it.each([
    ["POST", "", { name: MAX_NAME, nickname: MAX_NICKNAME }],
    ["POST", "/batch", { names: [MAX_NAME] }],
    ["PATCH", "/:id", { name: MAX_NAME, nickname: MAX_NICKNAME }],
    ["PATCH", "/me", { nickname: MAX_NICKNAME }],
    ["PATCH", "/me", { name: MAX_NAME, nickname: MAX_NICKNAME }],
  ])("%s %s saves texts at the maximum", async (method, path, body) => {
    const { id } = await register("Ana", { userId: "ana" })

    const answer = await send("ana", method, path.replace(":id", id), body)

    expect(answer.status).toBeLessThan(300)
    expect(players.rows.at(-1)).toMatchObject(
      "names" in body ? { name: MAX_NAME } : body
    )
  })

  it("lists an older player over the maximum and changes the other fields", async () => {
    const old = { name: "a".repeat(80), nickname: "b".repeat(50) }
    const { id } = await register("Guga", old)

    expect((await send("ana", "GET", "")).body.players).toMatchObject([old])
    expect(
      await send("ana", "PATCH", `/${id}`, { position: "goalkeeper" })
    ).toMatchObject({ status: 200, body: { ...old, position: "goalkeeper" } })
    expect(
      await send("ana", "PATCH", `/${id}`, { nickname: "Guga" })
    ).toMatchObject({ status: 200, body: { name: old.name, nickname: "Guga" } })
  })
})

describe("roles (RN-001, RN-002)", () => {
  const ADMIN_ROUTES = [
    ["POST", "", { name: "Guga" }],
    ["POST", "/batch", { names: ["Guga"] }],
    ["GET", "/attributes", undefined],
    [
      "PUT",
      "/attributes",
      {
        ratings: [
          {
            playerId: FIRST_ID,
            skill: "high",
            fieldPosition: "attack",
            pace: "fast",
          },
        ],
      },
    ],
    ["PATCH", "/:id", { name: "Outro" }],
    ["POST", "/:id/deactivate", undefined],
    ["POST", "/:id/reactivate", undefined],
    ["DELETE", "/:id", undefined],
  ] as const

  it.each(ADMIN_ROUTES)(
    "%s %s is only for admins",
    async (method, path, body) => {
      const { id } = await register("Guga")
      const before = structuredClone(players.rows)
      const target = path.replace(":id", id)

      for (const [account, status] of [
        [null, 401],
        ["stranger", 404],
        ["pedro", 403],
        ["mila", 403],
      ] as const) {
        expect((await send(account, method, target, body)).status).toBe(status)
      }
      expect(players.rows).toEqual(before)
      expect((await send("ana", method, target, body)).status).toBeLessThan(300)
    }
  )

  it.each([
    ["GET", "", undefined],
    ["PATCH", "/me", { nickname: "x" }],
    ["PUT", "/:id/photo", "photo"],
  ])("%s %s is for members only", async (method, path, kind) => {
    const { id } = await register("Guga")
    const body = kind === "photo" ? photo() : kind
    const target = path.replace(":id", id)

    expect((await send(null, method, target, body)).status).toBe(401)
    expect((await send("stranger", method, target, body)).status).toBe(404)
  })

  it.each([
    ["PATCH", "", { name: "Outro" }],
    ["POST", "/deactivate", undefined],
    ["POST", "/reactivate", undefined],
    ["DELETE", "", undefined],
    ["PUT", "/photo", "photo"],
  ])(
    "%s /:id%s answers the same 404 to another group, unknown and malformed ids",
    async (method, suffix, kind) => {
      const { id } = await register("Guga")
      const before = structuredClone(players.rows)
      const call = (target: string, slug?: string) =>
        send(
          "ana",
          method,
          `/${target}${suffix}`,
          kind === "photo" ? photo() : kind,
          slug
        )

      const ofAnotherGroup = await call(id, "other")

      expect(ofAnotherGroup.status).toBe(404)
      expect(ofAnotherGroup.body.code).toBe("not_found")
      expect(await call(UNKNOWN_ID)).toEqual(ofAnotherGroup)
      expect(await call("1")).toEqual(ofAnotherGroup)
      expect(await call("%00")).toEqual(ofAnotherGroup)
      expect(players.rows).toEqual(before)
      expect(images.size).toBe(0)
    }
  )
})

describe("attributes (RN-216)", () => {
  it.each(["olga", "ana"])("%s receives them in the list", async (account) => {
    await register("Guga")

    const { body } = await send(account, "GET", "")

    expect(playerWithAttributesListSchema.parse(body)).toEqual(body)
  })

  it.each(["mila", "pedro"])(
    "%s never receives them, in the list or in their own player",
    async (account) => {
      await register("Guga", { userId: account })

      const list = (await send(account, "GET", "")).body
      const mine = (await send(account, "PATCH", "/me", { nickname: "G" })).body

      expect(playerListSchema.parse(list)).toEqual(list)
      expect(playerSchema.parse(mine)).toEqual(mine)
      for (const attribute of ATTRIBUTES) {
        expect(JSON.stringify([list, mine])).not.toContain(attribute)
      }
    }
  )

  it("an admin receives them in their own player", async () => {
    await register("Ana", { userId: "ana" })

    const { body } = await send("ana", "PATCH", "/me", { nickname: "Aninha" })

    expect(playerWithAttributesSchema.parse(body)).toEqual(body)
  })
})

describe("GET players", () => {
  it("tells who has an account and who is the reader, never the account id", async () => {
    await register("Guga")
    await register("Pedro", { userId: "pedro", avatarKey: "p.webp" })
    await register("Mila", { userId: "mila" })

    const { status, body } = await send("pedro", "GET", "")

    expect(status).toBe(200)
    expect(
      body.players.map((player: Record<string, unknown>) => [
        player.name,
        player.hasAccount,
        player.isMe,
        player.avatarUrl,
      ])
    ).toEqual([
      ["Guga", false, false, null],
      ["Pedro", true, true, "https://api.test/uploads/p.webp"],
      ["Mila", true, false, null],
    ])
    expect(JSON.stringify(body)).not.toMatch(/userId|avatarKey|groupId/)
  })

  it("filters by status", async () => {
    await register("Guga")
    await register("Lucão", { status: "inactive" })

    const { body } = await send("pedro", "GET", "?status=inactive")

    expect(body.players).toMatchObject([{ name: "Lucão" }])
  })

  it.each(["?status=banned", "?status=", "?status=active&status=injured"])(
    "answers 400 to %s",
    async (query) => {
      const { status, body } = await send("pedro", "GET", query)

      expect(status).toBe(400)
      expect(Object.keys(body.details.fields)).toEqual(["status"])
    }
  )
})

describe("GET players/attributes (UC-39)", () => {
  const namesFor = async (query = "") =>
    (await send("ana", "GET", `/attributes${query}`)).body.players.map(
      ({ name }: Row) => name
    )

  it("answers the attributes and the date in the contract of the admins", async () => {
    await register("Guga", { attributesRatedAt: new Date("2026-12-20") })

    const { status, body } = await send("olga", "GET", "/attributes")

    expect(status).toBe(200)
    expect(playerWithAttributesListSchema.parse(body)).toEqual(body)
    expect(body.players).toMatchObject([
      { name: "Guga", attributesRatedAt: "2026-12-20T00:00:00.000Z" },
    ])
  })

  it("lists only the active and injured players of the group", async () => {
    await register("Ativo")
    await register("Lesionado", { status: "injured" })
    await register("Inativo", { status: "inactive" })
    await register("Alheio", { groupId: "other" })

    expect(await namesFor()).toEqual(["Ativo", "Lesionado"])
  })

  it.each([
    ["fixed", ["Linha"]],
    ["per_team", ["Linha"]],
    ["none", ["Goleiro", "Linha"]],
  ] as const)(
    "with goalkeepers in %s, lists %j (RN-215)",
    async (mode, names) => {
      players.goalkeeperMode = mode
      await register("Linha")
      await register("Goleiro", { position: "goalkeeper" })

      expect(await namesFor()).toEqual(names)
    }
  )

  it("filters by rated and refuses another value", async () => {
    await register("Avaliado", { attributesRatedAt: new Date() })
    await register("Pendente")

    expect(await namesFor()).toEqual(["Pendente", "Avaliado"])
    expect(await namesFor("?rated=true")).toEqual(["Avaliado"])
    expect(await namesFor("?rated=false")).toEqual(["Pendente"])
    expect(await send("ana", "GET", "/attributes?rated=yes")).toMatchObject({
      status: 400,
      body: { details: { fields: { rated: ["Escolha uma das opções."] } } },
    })
  })
})

describe("PUT players/attributes (UC-39)", () => {
  const MEDIUM = {
    skill: "medium",
    fieldPosition: "midfield",
    pace: "medium",
  } as const
  const HIGH = { skill: "high", fieldPosition: "attack", pace: "fast" } as const
  const rate = (ratings: unknown) =>
    send("ana", "PUT", "/attributes", { ratings })

  it("saves the values and one server time for everyone, and nothing else", async () => {
    const guga = await register("Guga", { nickname: "Zuza", elo: 1500 })
    const ana = await register("Ana")
    const other = await register("Outro")
    const before = structuredClone(players.rows)
    const startedAt = Date.now()

    const { status, body } = await rate([
      { playerId: guga.id, ...HIGH, attributesRatedAt: "2020-01-01", elo: 1 },
      { playerId: ana.id, ...MEDIUM },
    ])

    expect(status).toBe(200)
    expect(playerWithAttributesListSchema.parse(body)).toEqual(body)
    expect(body.players.map(({ name }: Row) => name)).toEqual(["Ana", "Guga"])
    const [ratedAt] = players.rows.map((row) => row.attributesRatedAt)
    expect(ratedAt?.getTime()).toBeGreaterThanOrEqual(startedAt)
    expect(ratedAt?.getTime()).toBeLessThanOrEqual(Date.now())
    expect(players.rows).toEqual([
      { ...before[0], ...HIGH, attributesRatedAt: ratedAt },
      { ...before[1], ...MEDIUM, attributesRatedAt: ratedAt },
      other,
    ])
    expect(other.attributesRatedAt).toBeNull()
  })

  it("renews the date when the values stay the same (RN-215)", async () => {
    const old = new Date("2026-01-01T00:00:00Z")
    const { id } = await register("Guga", { attributesRatedAt: old })

    const { body } = await rate([{ playerId: id, ...MEDIUM }])

    expect(Date.parse(body.players[0].attributesRatedAt)).toBeGreaterThan(
      old.getTime()
    )
  })

  it("rates an injured player, who stays injured", async () => {
    const { id } = await register("Guga", { status: "injured" })

    expect(await rate([{ playerId: id, ...HIGH }])).toMatchObject({
      status: 200,
      body: { players: [{ id, status: "injured", ...HIGH }] },
    })
    expect(players.rows).toMatchObject([{ id, status: "injured", ...HIGH }])
  })

  it("rates goalkeepers and inactive players too", async () => {
    const { id } = await register("Guga", {
      position: "goalkeeper",
      status: "inactive",
    })

    expect(await rate([{ playerId: id.toUpperCase(), ...HIGH }])).toMatchObject(
      { status: 200, body: { players: [{ id, ...HIGH }] } }
    )
  })

  it.each([
    ["of another group", FIRST_ID],
    ["unknown", UNKNOWN_ID],
  ])("answers 404 and saves nothing with a player %s", async (_case, id) => {
    await register("Alheio", { groupId: "other" })
    const mine = await register("Guga")
    const before = structuredClone(players.rows)

    const { status, body } = await rate([
      { playerId: mine.id, ...HIGH },
      { playerId: id, ...HIGH },
    ])

    expect(status).toBe(404)
    expect(apiErrorSchema.parse(body).code).toBe("not_found")
    expect(players.rows).toEqual(before)
  })

  it.each([
    ["an empty list", [], ["ratings"]],
    [
      "a repeated player",
      [
        { playerId: FIRST_ID, ...HIGH },
        { playerId: FIRST_ID.toUpperCase(), ...MEDIUM },
      ],
      ["ratings.1.playerId"],
    ],
    [
      "an unknown level",
      [{ playerId: FIRST_ID, ...HIGH, skill: "fast" }],
      ["ratings.0.skill"],
    ],
    [
      "a missing attribute",
      [{ playerId: FIRST_ID, ...HIGH, pace: undefined }],
      ["ratings.0.pace"],
    ],
  ])("answers 400 to %s and saves nothing", async (_case, ratings, fields) => {
    await register("Guga")
    const before = structuredClone(players.rows)

    const { status, body } = await rate(ratings)

    expect(status).toBe(400)
    expect(Object.keys(body.details.fields)).toEqual(fields)
    expect(players.rows).toEqual(before)
  })

  it.each([
    [500, 200],
    [501, 400],
  ])("answers a batch of %i players with %i", async (count, expected) => {
    await players.create(
      "racha",
      Array.from({ length: count }, (_, index) =>
        newPlayer({ name: `J${index}` }, { initialElo: 1200, now: new Date() })
      )
    )

    const { status } = await rate(
      players.rows.map(({ id }) => ({ playerId: id, ...HIGH }))
    )

    expect(status).toBe(expected)
    expect(
      players.rows.filter((row) => row.attributesRatedAt !== null)
    ).toHaveLength(expected === 200 ? count : 0)
  })
})

describe("POST players (RN-151, RN-215)", () => {
  it("creates with only the name", async () => {
    const { status, body } = await send("ana", "POST", "", { name: " Guga " })

    expect(status).toBe(201)
    expect(playerWithAttributesSchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      id: expect.any(String),
      name: "Guga",
      nickname: null,
      position: "outfield",
      type: "regular",
      status: "active",
      elo: 1350,
      avatarUrl: null,
      hasAccount: false,
      isMe: false,
      isRemoved: false,
      skill: "medium",
      fieldPosition: "midfield",
      pace: "medium",
      attributesRatedAt: null,
    })
  })

  it("answers 400 without a name and saves nothing", async () => {
    const { status, body } = await send("ana", "POST", "", { name: " " })

    expect(status).toBe(400)
    expect(body.details.fields).toEqual({
      name: ["Dá um nome para o jogador."],
    })
    expect(players.rows).toEqual([])
  })
})

describe("POST players/batch (UC-04 A1)", () => {
  it("creates one player per visible line, in order", async () => {
    const { status, body } = await send("ana", "POST", "/batch", {
      names: ["Guga", "", " Lucão ", "\u200b", "Guga"],
    })

    expect(status).toBe(201)
    expect(playerWithAttributesListSchema.parse(body)).toEqual(body)
    expect(body.players.map(({ name }: Row) => name)).toEqual([
      "Guga",
      "Lucão",
      "Guga",
    ])
    expect(players.rows).toHaveLength(3)
  })

  it.each([
    [200, 201],
    [201, 400],
  ])("answers a batch of %i names with %i", async (count, expected) => {
    const names = Array.from({ length: count }, (_, index) => `J${index}`)

    const { status } = await send("ana", "POST", "/batch", { names })

    expect(status).toBe(expected)
    expect(players.rows).toHaveLength(expected === 201 ? count : 0)
  })

  it("answers 400 in names when no line is left", async () => {
    const { status, body } = await send("ana", "POST", "/batch", {
      names: ["", " "],
    })

    expect(status).toBe(400)
    expect(Object.keys(body.details.fields)).toEqual(["names"])
  })
})

describe("PATCH players/:id", () => {
  it("changes only what comes and does not rate the player", async () => {
    const { id } = await register("Gustavo")

    const { status, body } = await send("ana", "PATCH", `/${id}`, {
      nickname: "Guga",
      position: "goalkeeper",
    })

    expect(status).toBe(200)
    expect(playerWithAttributesSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({
      name: "Gustavo",
      nickname: "Guga",
      position: "goalkeeper",
      attributesRatedAt: null,
    })
    expect(changes).toEqual([
      { groupId: "racha", playerId: id, changedBy: "ana" },
    ])
  })

  it("rates the player even when the values stay the same (RN-215)", async () => {
    const { id } = await register("Guga")

    const { body } = await send("ana", "PATCH", `/${id}`, {
      skill: "medium",
      fieldPosition: "midfield",
      pace: "medium",
    })

    expect(Date.parse(body.attributesRatedAt)).toBeGreaterThan(
      Date.now() - 60_000
    )
  })

  it("answers 400 with nothing to change", async () => {
    const { id } = await register("Guga")

    expect((await send("ana", "PATCH", `/${id}`, { elo: 3000 })).status).toBe(
      400
    )
  })
})

describe("the open games", () => {
  it("are told of each write, in the group of who wrote", async () => {
    const { id } = await register("Pedro", { userId: "pedro" })
    expect(told.splice(0)).toEqual(["racha"])

    for (const [account, method, path, body] of [
      ["ana", "POST", "/batch", { names: ["Um", "Dois"] }],
      ["ana", "PATCH", `/${id}`, { type: "guest" }],
      ["pedro", "PATCH", "/me", { nickname: "Pepê" }],
      ["pedro", "PUT", `/${id}/photo`, photo()],
      ["ana", "POST", `/${id}/deactivate`, undefined],
      ["ana", "POST", `/${id}/reactivate`, undefined],
      ["ana", "DELETE", `/${id}`, undefined],
    ] as const) {
      const { status } = await send(account, method, path, body)
      expect(status).toBeLessThan(300)
      expect([path, told.splice(0)]).toEqual([path, ["racha"]])
    }
  })
})

describe("PATCH players/me", () => {
  it.each([
    { name: "Pedro Souza" },
    { nickname: "Pedrinho" },
    { name: "Pedro Souza", nickname: null },
  ])("changes only %o, and only in the reader's player", async (changes) => {
    await register("Guga")
    await register("Pedro", { userId: "pedro", nickname: "Pepê" })
    const [guga, pedro] = structuredClone(players.rows)

    const { status, body } = await send("pedro", "PATCH", "/me", changes)

    expect(status).toBe(200)
    expect(body).toMatchObject({ ...changes, isMe: true })
    expect(players.rows).toEqual([guga, { ...pedro, ...changes }])
  })

  it("leaves the player of the same account in another group as it was (RN-240)", async () => {
    await register("Pedro", { userId: "pedro" })
    const other = await register("Pedro", { userId: "pedro", groupId: "other" })
    const before = structuredClone(other)

    await send("pedro", "PATCH", "/me", { name: "Novo", nickname: "N" })

    expect(players.rows[0]?.name).toBe("Novo")
    expect(other).toEqual(before)
  })

  it("never saves position, type, status, elo or attributes (UC-04)", async () => {
    await register("Pedro", { userId: "pedro" })
    const before = structuredClone(players.rows)
    const forbidden = {
      position: "goalkeeper",
      type: "guest",
      status: "injured",
      elo: 3000,
      skill: "high",
      fieldPosition: "attack",
      pace: "fast",
    }

    expect((await send("pedro", "PATCH", "/me", forbidden)).status).toBe(400)
    expect(players.rows).toEqual(before)
    const { status } = await send("pedro", "PATCH", "/me", {
      ...forbidden,
      name: "Pedro Souza",
    })
    expect(status).toBe(200)
    expect(players.rows).toEqual([{ ...before[0], name: "Pedro Souza" }])
  })

  it("answers 404 to a member without a player", async () => {
    await register("Guga")

    const { status, body } = await send("pedro", "PATCH", "/me", {
      nickname: "x",
    })

    expect(status).toBe(404)
    expect(apiErrorSchema.parse(body).code).toBe("not_found")
  })
})

describe("deactivate and reactivate (UC-04 A2)", () => {
  it("change the status, and repeating is not an error", async () => {
    const { id } = await register("Guga")

    for (const [action, status] of [
      ["deactivate", "inactive"],
      ["deactivate", "inactive"],
      ["reactivate", "active"],
      ["reactivate", "active"],
    ]) {
      const answer = await send("ana", "POST", `/${id}/${action}`)
      expect(answer).toMatchObject({ status: 200, body: { status } })
      expect(playerWithAttributesSchema.parse(answer.body)).toEqual(answer.body)
    }
  })

  it("tell the games, with who asked (RN-034)", async () => {
    const { id } = await register("Guga")

    await send("ana", "POST", `/${id}/deactivate`)
    await send("olga", "POST", `/${id}/reactivate`)

    expect(changes).toEqual([
      { groupId: "racha", playerId: id, status: "inactive", changedBy: "ana" },
      { groupId: "racha", playerId: id, status: "active", changedBy: "olga" },
    ])
  })
})

describe("DELETE players/:id (RN-004)", () => {
  it("answers 204 and deletes the player and the photo", async () => {
    const { id } = await register("Guga")
    await send("ana", "PUT", `/${id}/photo`, photo())
    expect(images.size).toBe(1)

    expect(await send("ana", "DELETE", `/${id}`)).toEqual({
      status: 204,
      body: null,
    })
    expect(players.rows).toEqual([])
    expect(images.size).toBe(0)
  })

  it("answers 409 to a player with history and keeps it", async () => {
    const { id } = await register("Guga")
    players.withHistory.add(id)

    expect(await send("ana", "DELETE", `/${id}`)).toEqual({
      status: 409,
      body: {
        code: "player_has_history",
        message: "Este jogador tem jogos no histórico. Dá para inativar.",
      },
    })
    expect(players.rows).toHaveLength(1)
  })
})

describe("PUT players/:id/photo (RN-240)", () => {
  it.each(["ana", "pedro"])(
    "%s changes the photo of Pedro",
    async (account) => {
      const { id } = await register("Pedro", { userId: "pedro" })

      const { status, body } = await send(
        account,
        "PUT",
        `/${id}/photo`,
        photo()
      )

      expect(status).toBe(200)
      expect(playerPhotoSchema.parse(body)).toEqual(body)
      expect(body).toEqual({
        avatarUrl: "https://api.test/uploads/photo-0.webp",
      })
    }
  )

  it.each(["mila", "pedro"])(
    "%s cannot change the photo of someone else",
    async (account) => {
      const { id } = await register("Guga")

      expect((await send(account, "PUT", `/${id}/photo`, photo())).status).toBe(
        403
      )
      expect(images.size).toBe(0)
    }
  )
})

describe("the limits of an account", () => {
  const LIMITED = { status: 429, body: { code: "rate_limited" } }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("let it change its own player 30 times a minute", async () => {
    await register("Pedro", { userId: "pedro" })
    await register("Mila", { userId: "mila" })
    const rename = (account: string, name: string) =>
      send(account, "PATCH", "/me", { name })
    for (let sent = 1; sent <= 30; sent++) {
      expect((await rename("pedro", `Pedro ${sent}`)).status).toBe(200)
    }
    told = []

    expect(await rename("pedro", "Pedro 31")).toMatchObject(LIMITED)
    expect(players.rows[0]?.name).toBe("Pedro 30")
    expect(told).toEqual([])

    expect((await rename("mila", "Milena")).status).toBe(200)
  })

  it("let it send 30 photos a minute, and refuse the next one before reading it", async () => {
    const { id } = await register("Pedro", { userId: "pedro" })
    const change = (account: string, body: FormData) =>
      send(account, "PUT", `/${id}/photo`, body)
    for (let sent = 1; sent <= 30; sent++) {
      expect((await change("pedro", photo())).status).toBe(200)
    }
    const saved = [...images]
    told = []

    expect(await change("pedro", photo())).toMatchObject(LIMITED)
    const unreadable = new FormData()
    unreadable.append("unknown", new File([], "a.jpg"))
    expect(await change("pedro", unreadable)).toMatchObject(LIMITED)
    expect([...images]).toEqual(saved)
    expect(told).toEqual([])

    expect((await change("ana", photo())).status).toBe(200)
  })
})

describe("removed player (RN-235, RN-236)", () => {
  const REMOVED = {
    name: "Jogador removido",
    status: "inactive",
    removedAt: new Date("2026-12-27T12:00:00Z"),
  } as const
  const RATING = { skill: "high", fieldPosition: "attack", pace: "fast" }

  it("says so in the list, to every member", async () => {
    await register("Guga")
    await register("Pedro", REMOVED)

    const { body } = await send("pedro", "GET", "")

    expect(playerListSchema.parse(body)).toEqual(body)
    expect(body.players).toMatchObject([
      { name: "Guga", isRemoved: false },
      {
        name: "Jogador removido",
        nickname: null,
        avatarUrl: null,
        status: "inactive",
        hasAccount: false,
        isRemoved: true,
      },
    ])
    expect(JSON.stringify(body)).not.toContain("removedAt")
  })

  it.each([
    ["PATCH", "/:id", { name: "Pedro" }],
    ["POST", "/:id/deactivate", undefined],
    ["POST", "/:id/reactivate", undefined],
    ["PUT", "/:id/photo", "photo"],
    ["PUT", "/attributes", "ratings"],
  ])("%s %s answers 409 and changes nothing", async (method, path, kind) => {
    const guga = await register("Guga")
    const { id } = await register("Pedro", REMOVED)
    const before = structuredClone(players.rows)
    const ratings = [guga.id, id].map((playerId) => ({ playerId, ...RATING }))
    const body =
      kind === "photo" ? photo() : kind === "ratings" ? { ratings } : kind

    expect(await send("ana", method, path.replace(":id", id), body)).toEqual({
      status: 409,
      body: {
        code: "player_removed",
        message: "Não dá mais para alterar este jogador: a conta foi excluída.",
      },
    })
    expect(players.rows).toEqual(before)
    expect(images.size).toBe(0)
  })

  it("is not up for rating", async () => {
    await register("Guga")
    await register("Pedro", REMOVED)

    const { body } = await send("ana", "GET", "/attributes")

    expect(body.players.map(({ name }: Row) => name)).toEqual(["Guga"])
  })
})
