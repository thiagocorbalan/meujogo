import { Global, Module, type INestApplication } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { ThrottlerModule } from "@nestjs/throttler"
import {
  apiErrorSchema,
  currentSessionResponseSchema,
  sessionSameDayErrorSchema,
  sessionSchema,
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
import { LIVE_UPDATES } from "../../kernel/live-updates.js"
import { PRIVATE_IMAGE_STORE } from "../../kernel/private-image-store.js"
import { READ_SNAPSHOT } from "../../kernel/read-snapshot.js"
import {
  AFTER_COMMIT,
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from "../../kernel/transaction-runner.js"
import { VENUE_VESTS } from "../../kernel/venue-vests.js"
import { UnexpectedErrorFilter } from "../../unexpected-error.filter.js"
import {
  ROSTER_READER,
  type RosterReader,
} from "./application/ports/attendance-roster.js"
import {
  CURRENT_SESSION_READER,
  type CurrentSessionReader,
} from "./application/ports/current-session-reader.js"
import { MATCH_EVENT_READER } from "./application/ports/match-event-store.js"
import { MATCH_READER } from "./application/ports/match-store.js"
import {
  SESSION_CANCELER,
  type SessionCanceler,
} from "./application/ports/session-canceler.js"
import {
  SESSION_FINDER,
  type SessionFinder,
} from "./application/ports/session-finder.js"
import {
  SESSION_LOCK,
  type SessionLock,
} from "./application/ports/session-lock.js"
import {
  SESSION_SCHEDULER,
  type NewSession,
  type SessionScheduler,
} from "./application/ports/session-scheduler.js"
import type { SessionRef } from "./application/session-ref.js"
import type { Period } from "./domain/game-day.js"
import { SessionBusyError } from "./domain/session-errors.js"
import type { Session, SessionConfig } from "./domain/session.js"
import { SessionTransactionRunner } from "./infrastructure/session-transaction-runner.js"
import { SESSION_ERROR_RESPONSES } from "./presentation/session-error-responses.js"
import { SessionsModule } from "./sessions.module.js"

const ROLES: Record<string, GroupRole> = {
  olga: "owner",
  ana: "admin",
  mila: "moderator",
  pedro: "player",
}

const UNKNOWN_ID = "7b9d4e2a-5c1f-4a8b-8e3d-6f0a1b2c3d4e"
const ARENA_ID = "3f0c2b1e-8a4d-4c6f-9b7e-000000000001"
const ARCHIVED_ID = "3f0c2b1e-8a4d-4c6f-9b7e-000000000002"

const NOON = "2026-12-29T15:00:00.000Z"
const EIGHT = "2026-12-29T23:00:00.000Z"
const TEN = "2026-12-30T01:00:00.000Z"

const CONFIG: SessionConfig = {
  fieldPlayersPerTeam: 4,
  maxTeams: 3,
  sessionDurationMin: 60,
  matchDurationMin: 10,
  changeoverEnabled: false,
  changeoverMin: 2,
  goalkeeperMode: "fixed",
  rotationMode: "two_in_a_row",
  leftoverPolicy: "rotate_loser",
  assistsEnabled: true,
  drawMode: "balanced",
  eloKFactor: 32,
}

type Row = { -readonly [Key in keyof Session]: Session[Key] } & {
  groupId: string
}

/** Every group has the same venues, without a name nor an address, and no players. */
class InMemorySessions
  implements
    TransactionRunner,
    SessionScheduler,
    SessionFinder,
    SessionLock,
    SessionCanceler,
    CurrentSessionReader,
    RosterReader
{
  rows: Row[] = []
  config = CONFIG
  isBusy = false

  async run<Result>(work: () => Promise<Result>) {
    if (this.isBusy) throw new SessionBusyError()
    return work()
  }

  async lockConfig() {
    return this.config
  }

  async readConfig() {
    return this.config
  }

  async hasInProgress(groupId: string) {
    return this.of(groupId).some(({ status }) => status === "in_progress")
  }

  async listBetween(groupId: string, { from, to }: Period) {
    return this.of(groupId).filter(
      ({ startsAt }) => startsAt >= from && startsAt <= to
    )
  }

  async findVenue(_groupId: string, id: string) {
    if (id !== ARENA_ID && id !== ARCHIVED_ID) return null
    const isArchived = id === ARCHIVED_ID
    return { id, name: null, address: null, mapsUrl: null, isArchived }
  }

  async create(groupId: string, { venueId, ...session }: NewSession) {
    const id = `5a0c2b1e-8a4d-4c6f-9b7e-${String(this.rows.length).padStart(12, "0")}`
    const venue = { id: venueId, name: null, address: null, mapsUrl: null }
    this.rows.push({ ...session, id, groupId, venue })
    return id
  }

  async find({ groupId, sessionId }: SessionRef) {
    return this.of(groupId).find(({ id }) => id === sessionId) ?? null
  }

  async lock(ref: SessionRef) {
    const found = await this.find(ref)
    return found && { ...found }
  }

  async cancel(ref: SessionRef) {
    const row = await this.find(ref)
    if (row) row.status = "canceled"
  }

  async listCandidates(groupId: string) {
    return this.of(groupId).filter(({ status }) =>
      ["preparing", "drawn", "in_progress"].includes(status)
    )
  }

  async findLatestStart(groupId: string) {
    return this.of(groupId).at(-1)?.startsAt ?? null
  }

  async read() {
    return { players: [], teams: [] }
  }

  private of(groupId: string) {
    return this.rows.filter((row) => row.groupId === groupId)
  }
}

let sessions: InMemorySessions
let app: INestApplication
let url: string

beforeEach(async () => {
  sessions = new InMemorySessions()
  const shared = [
    { provide: DATABASE, useValue: null },
    { provide: TRANSACTION_RUNNER, useValue: null },
    {
      provide: READ_SNAPSHOT,
      useValue: { inSnapshot: (work: () => unknown) => work() },
    },
    { provide: AFTER_COMMIT, useValue: null },
    { provide: IMAGE_STORE, useValue: null },
    {
      provide: PRIVATE_IMAGE_STORE,
      useValue: { listSavedBefore: async () => [] },
    },
    {
      provide: ConfigService,
      useValue: new ConfigService({ BETTER_AUTH_URL: "https://api.test" }),
    },
    { provide: VENUE_VESTS, useValue: null },
    { provide: LIVE_UPDATES, useValue: { publish: () => {} } },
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

  const builder = Test.createTestingModule({
    imports: [
      ThrottlerModule.forRoot(ADMIN_THROTTLERS),
      SharedModule,
      SessionsModule,
    ],
    providers: [
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      {
        provide: APP_FILTER,
        useFactory: () => new DomainErrorFilter(SESSION_ERROR_RESPONSES),
      },
    ],
  })
  for (const port of [
    SessionTransactionRunner,
    SESSION_SCHEDULER,
    SESSION_FINDER,
    SESSION_LOCK,
    SESSION_CANCELER,
    CURRENT_SESSION_READER,
    ROSTER_READER,
  ]) {
    builder.overrideProvider(port).useValue(sessions)
  }
  builder
    .overrideProvider(MATCH_READER)
    .useValue({ listMatches: async () => [] })
    .overrideProvider(MATCH_EVENT_READER)
    .useValue({ listScoringEvents: async () => new Map() })
  const moduleRef = await builder.compile()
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
  const response = await fetch(`${url}/groups/${slug}/sessions${path}`, {
    method,
    headers: {
      ...(account && { cookie: account }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

const requestAt = (startsAt: string, extra = {}) => ({
  startsAt,
  venueId: ARENA_ID,
  ...extra,
})

async function schedule(startsAt = EIGHT): Promise<Row> {
  await send("ana", "POST", "", requestAt(startsAt, { confirmSameDay: true }))
  const row = sessions.rows.at(-1)
  if (!row) throw new Error("Not scheduled")
  return row
}

describe("roles (RN-001, RN-142)", () => {
  it.each([
    [null, 401],
    ["stranger", 404],
    ["pedro", 403],
    ["mila", 201],
    ["ana", 201],
    ["olga", 201],
  ])("%s creates with %i", async (account, status) => {
    const answer = await send(account, "POST", "", requestAt(EIGHT))

    expect(answer.status).toBe(status)
    expect(sessions.rows).toHaveLength(status === 201 ? 1 : 0)
  })

  it.each([
    [null, 401],
    ["stranger", 404],
    ["pedro", 403],
    ["mila", 403],
    ["ana", 200],
    ["olga", 200],
  ])("%s cancels with %i", async (account, status) => {
    const row = await schedule()

    expect((await send(account, "POST", `/${row.id}/cancel`)).status).toBe(
      status
    )
    expect(row.status).toBe(status === 200 ? "canceled" : "preparing")
  })

  it.each([
    [null, 401],
    ["stranger", 404],
    ["pedro", 200],
    ["mila", 200],
    ["ana", 200],
    ["olga", 200],
  ])("%s reads with %i", async (account, status) => {
    const { id } = await schedule()

    expect((await send(account, "GET", "/current")).status).toBe(status)
    expect((await send(account, "GET", `/${id}`)).status).toBe(status)
  })
})

describe("group scope (RN-002)", () => {
  it.each([
    ["GET", ""],
    ["POST", "/cancel"],
  ])(
    "%s /:sessionId%s answers the same 404 to another group, unknown and malformed ids",
    async (method, suffix) => {
      const row = await schedule()
      const call = (id: string, slug?: string) =>
        send("ana", method, `/${id}${suffix}`, undefined, slug)

      const ofAnotherGroup = await call(row.id, "other")

      expect(ofAnotherGroup.status).toBe(404)
      expect(ofAnotherGroup.body.code).toBe("not_found")
      expect(await call(UNKNOWN_ID)).toEqual(ofAnotherGroup)
      expect(await call("1")).toEqual(ofAnotherGroup)
      expect(await call("%00")).toEqual(ofAnotherGroup)
      expect(row.status).toBe("preparing")
    }
  )

  it("does not mix the sessions of two groups", async () => {
    await schedule()

    const { body } = await send("pedro", "GET", "/current", undefined, "other")
    expect(body).toMatchObject({ session: null, suggestedStartsAt: null })
    expect(
      (await send("ana", "POST", "", requestAt(EIGHT), "other")).status
    ).toBe(201)
  })
})

describe("POST sessions (UC-06)", () => {
  it("creates it in preparation with the configuration of the group", async () => {
    const { status, body } = await send("mila", "POST", "", {
      ...requestAt("2026-12-29T20:00:00-03:00"),
      status: "closed",
      matchFormat: "single",
      plannedMatches: 99,
    })

    expect(status).toBe(201)
    expect(sessionSchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      id: expect.any(String),
      startsAt: EIGHT,
      status: "preparing",
      matchFormat: "short",
      plannedMatches: 6,
      venue: { id: ARENA_ID, name: null, address: null, mapsUrl: null },
      config: CONFIG,
      teams: [],
      queue: [],
      setup: null,
      matches: [],
      changeover: null,
      result: null,
    })
  })

  it.each([
    undefined,
    [],
    {},
    { startsAt: EIGHT },
    { venueId: ARENA_ID },
    requestAt("29/12/2026"),
    requestAt(EIGHT, { venueId: "1" }),
    requestAt(EIGHT, { confirmSameDay: "yes" }),
  ])("answers 400 to a bad body and saves nothing (%#)", async (request) => {
    const { status, body } = await send("ana", "POST", "", request)

    expect(status).toBe(400)
    expect(apiErrorSchema.parse(body)).toEqual(body)
    expect(body.code).toBe("validation_failed")
    expect(sessions.rows).toEqual([])
  })

  it("tells the time of the other one on the same day, and creates once confirmed (RN-030)", async () => {
    await schedule(EIGHT)

    const { status, body } = await send("ana", "POST", "", requestAt(TEN))

    expect(status).toBe(409)
    expect(sessionSameDayErrorSchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      code: "session_same_day",
      message: "Já existe um jogo neste dia.",
      details: { startsAt: EIGHT },
    })
    expect(sessions.rows).toHaveLength(1)

    const confirmed = requestAt(TEN, { confirmSameDay: true })
    expect((await send("ana", "POST", "", confirmed)).status).toBe(201)
  })

  it("refuses the same time, even confirmed (RN-030)", async () => {
    await schedule(EIGHT)

    expect(
      await send("ana", "POST", "", requestAt(EIGHT, { confirmSameDay: true }))
    ).toEqual({
      status: 409,
      body: {
        code: "session_already_exists",
        message: "Já tem um jogo marcado neste dia e hora.",
      },
    })
  })

  it("is refused while a session is in progress (RN-021)", async () => {
    const row = await schedule(EIGHT)
    row.status = "in_progress"

    expect(
      await send("ana", "POST", "", requestAt("2027-01-05T23:00:00Z"))
    ).toEqual({
      status: 409,
      body: {
        code: "session_in_progress",
        message: "Tem um jogo rolando agora.",
      },
    })
  })

  it.each([
    [ARCHIVED_ID, 409, "venue_archived"],
    [UNKNOWN_ID, 404, "not_found"],
  ])("refuses the venue %s", async (venueId, status, code) => {
    expect(
      await send("ana", "POST", "", requestAt(EIGHT, { venueId }))
    ).toMatchObject({ status, body: { code } })
    expect(sessions.rows).toEqual([])
  })

  it("answers 503 when others hold the group for too long", async () => {
    sessions.isBusy = true

    expect(await send("ana", "POST", "", requestAt(EIGHT))).toEqual({
      status: 503,
      body: {
        code: "session_busy",
        message: "Muita gente mexendo neste jogo agora. Tenta de novo.",
      },
    })
  })
})

describe("GET sessions/current", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOON) })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("is empty before the first session", async () => {
    const { status, body } = await send("pedro", "GET", "/current")

    expect(status).toBe(200)
    expect(currentSessionResponseSchema.parse(body)).toEqual(body)
    expect(body).toEqual({
      session: null,
      suggestedStartsAt: null,
      newSession: { plannedMatches: 6, matchDurationMin: 10 },
    })
  })

  it("answers the session and the suggestion of one week later", async () => {
    const { id } = await schedule(EIGHT)

    const { body } = await send("pedro", "GET", "/current")

    expect(currentSessionResponseSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({
      session: { id, startsAt: EIGHT },
      suggestedStartsAt: "2027-01-05T23:00:00.000Z",
    })
  })

  it("moves on from a forgotten session once its day is over", async () => {
    const forgotten = await schedule("2026-12-28T23:00:00.000Z")

    const alone = await send("pedro", "GET", "/current")
    expect(alone.body).toMatchObject({
      session: { id: forgotten.id, status: "preparing" },
      suggestedStartsAt: "2027-01-04T23:00:00.000Z",
    })

    const next = await schedule("2027-01-04T23:00:00.000Z")

    const { body } = await send("pedro", "GET", "/current")
    expect(currentSessionResponseSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({ session: { id: next.id } })
    expect(forgotten.status).toBe("preparing")
  })

  it("suggests no date that has passed", async () => {
    await schedule("2026-12-08T23:00:00.000Z")

    const { body } = await send("pedro", "GET", "/current")

    expect(body).toMatchObject({ suggestedStartsAt: EIGHT })
  })
})

describe("GET sessions/:sessionId", () => {
  it("keeps the configuration of when it was created (RN-012)", async () => {
    const { id } = await schedule()
    sessions.config = { ...CONFIG, matchDurationMin: 20, maxTeams: 6 }

    const { status, body } = await send("pedro", "GET", `/${id}`)

    expect(status).toBe(200)
    expect(sessionSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({ plannedMatches: 6, config: CONFIG })
    expect(JSON.stringify(body)).not.toContain("groupId")
  })
})

describe("POST sessions/:sessionId/cancel (RN-142)", () => {
  it("cancels, and repeating is not an error", async () => {
    const { id } = await schedule()

    for (const attempt of ["first", "repeated"]) {
      const { status, body } = await send("ana", "POST", `/${id}/cancel`)
      expect([attempt, status]).toEqual([attempt, 200])
      expect(sessionSchema.parse(body)).toEqual(body)
      expect(body).toMatchObject({ id, status: "canceled" })
    }
  })

  it.each(["in_progress", "closed", "voided"] as const)(
    "is refused to a %s one",
    async (state) => {
      const row = await schedule()
      row.status = state

      expect(await send("olga", "POST", `/${row.id}/cancel`)).toEqual({
        status: 409,
        body: {
          code: "session_already_started",
          message: "O jogo já começou.",
        },
      })
      expect(row.status).toBe(state)
    }
  )
})
