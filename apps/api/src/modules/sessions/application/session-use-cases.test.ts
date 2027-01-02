import { beforeEach, describe, expect, it } from "vitest"
import type {
  LiveUpdates,
  SessionChange,
} from "../../../kernel/live-updates.js"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { ReadSnapshot } from "../../../kernel/read-snapshot.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { VenueArchivedError } from "../../../kernel/venue-archived.error.js"
import type { Period } from "../domain/game-day.js"
import {
  SessionAlreadyExistsError,
  SessionAlreadyStartedError,
  SessionInProgressError,
  SessionSameDayError,
} from "../domain/session-errors.js"
import {
  NOT_STARTED_STATUSES,
  countsAsGame,
  type SessionStatus,
} from "../domain/session-status.js"
import type { Session, SessionConfig } from "../domain/session.js"
import { CancelSession } from "./cancel-session.js"
import { CreateSession } from "./create-session.js"
import { DescribeSession } from "./describe-session.js"
import { GetCurrentSession } from "./get-current-session.js"
import { GetSession } from "./get-session.js"
import type { CurrentSessionReader } from "./ports/current-session-reader.js"
import type { SessionCanceler } from "./ports/session-canceler.js"
import type { SessionFinder } from "./ports/session-finder.js"
import type { SessionLock } from "./ports/session-lock.js"
import type {
  NewSession,
  SchedulableVenue,
  SessionScheduler,
} from "./ports/session-scheduler.js"
import type { SessionRef } from "./session-ref.js"

const now = new Date("2026-12-29T15:00:00Z")

const EIGHT = new Date("2026-12-29T20:00:00-03:00")
const TEN = new Date("2026-12-29T22:00:00-03:00")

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

const ARENA = { id: "arena", name: "Arena", address: null, mapsUrl: null }

/** One group, "group_1", whose lock lasts until the transaction ends, as in the database. */
class FakeSessions
  implements
    TransactionRunner,
    SessionScheduler,
    SessionFinder,
    SessionLock,
    SessionCanceler,
    CurrentSessionReader
{
  config = CONFIG
  saved: Session[] = []
  canceledAt: Date | null = null
  venues: SchedulableVenue[] = [
    { ...ARENA, isArchived: false },
    { ...ARENA, id: "old", isArchived: true },
  ]
  isLocked = false
  private readonly waiting: (() => void)[] = []

  given(startsAt: Date, status: SessionStatus = "preparing"): Session {
    const session: Session = {
      id: `session_${String(this.saved.length + 1)}`,
      startsAt,
      status,
      matchFormat: "short",
      plannedMatches: 6,
      venue: ARENA,
      config: CONFIG,
    }
    this.saved.push(session)
    return session
  }

  async run<Result>(work: () => Promise<Result>): Promise<Result> {
    try {
      return await work()
    } finally {
      this.isLocked = false
      this.waiting.shift()?.()
    }
  }

  async lockConfig() {
    if (this.isLocked) {
      await new Promise<void>((resolve) => this.waiting.push(resolve))
    }
    this.isLocked = true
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

  async findVenue(groupId: string, venueId: string) {
    if (groupId !== "group_1") return null
    return this.venues.find(({ id }) => id === venueId) ?? null
  }

  async create(_groupId: string, { startsAt, ...session }: NewSession) {
    const { id } = this.given(startsAt)
    const { status, plannedMatches, config } = session
    this.replace(id, { status, plannedMatches, config })
    return id
  }

  async find({ groupId, sessionId }: SessionRef) {
    return this.of(groupId).find(({ id }) => id === sessionId) ?? null
  }

  async lock(ref: SessionRef) {
    this.isLocked = true
    return this.find(ref)
  }

  async cancel({ sessionId }: SessionRef, canceledAt: Date) {
    if (!this.isLocked) throw new Error("Written without the lock")
    this.canceledAt = canceledAt
    this.replace(sessionId, { status: "canceled" })
  }

  async listCandidates(groupId: string, now: Date) {
    const notStarted: readonly SessionStatus[] = NOT_STARTED_STATUSES
    const byStart = this.of(groupId)
      .filter(({ status }) => notStarted.includes(status))
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    return [
      this.of(groupId).find(({ status }) => status === "in_progress"),
      byStart.findLast(({ startsAt }) => startsAt <= now),
      byStart.find(({ startsAt }) => startsAt > now),
    ].filter((session) => session !== undefined)
  }

  async findLatestStart(groupId: string) {
    const starts = this.of(groupId)
      .filter(({ status }) => countsAsGame(status))
      .map(({ startsAt }) => startsAt.getTime())
    return starts.length > 0 ? new Date(Math.max(...starts)) : null
  }

  async readConfig() {
    return this.config
  }

  private of(groupId: string) {
    return groupId === "group_1" ? this.saved : []
  }

  private replace(sessionId: string, changes: Partial<Session>) {
    this.saved = this.saved.map((session) =>
      session.id === sessionId ? { ...session, ...changes } : session
    )
  }
}

const snapshot: ReadSnapshot = { inSnapshot: (work) => work() }

/** Of sessions without players, teams nor matches. */
const describer = new DescribeSession(
  { read: async () => ({ players: [], teams: [] }) },
  { readSetup: async () => null },
  { readVestSet: async () => [] },
  {
    listMatches: async () => [],
    findMatch: async () => null,
    listParticipations: async () => [],
  },
  {
    listEvents: async () => [],
    listScoringEvents: async () => new Map(),
    hasEvent: async () => false,
    readSquadRecord: async () => null,
  },
  { findResult: async () => null },
  () => now
)

let sessions: FakeSessions
let published: SessionChange[]

const updates: LiveUpdates = {
  publish: (change) => published.push(change),
}

beforeEach(() => {
  sessions = new FakeSessions()
  published = []
})

function create(
  input: Partial<Parameters<CreateSession["execute"]>[0]> = {}
): Promise<Session> {
  return new CreateSession(sessions, sessions, updates).execute({
    groupId: "group_1",
    venueId: "arena",
    startsAt: TEN,
    confirmSameDay: false,
    ...input,
  })
}

function get(groupId: string, sessionId: string) {
  return new GetSession(snapshot, sessions, describer, () => now).execute({
    groupId,
    sessionId,
  })
}

describe("CreateSession (UC-06)", () => {
  it("creates it in preparation, with the venue and the planned matches", async () => {
    const created = await create()

    expect(created).toEqual({
      id: "session_1",
      startsAt: TEN,
      status: "preparing",
      matchFormat: "short",
      plannedMatches: 6,
      venue: ARENA,
      config: CONFIG,
    })
    expect(sessions.saved).toEqual([created])
  })

  it("copies the configuration, which a later change does not reach (RN-012)", async () => {
    sessions.config = {
      ...CONFIG,
      changeoverEnabled: true,
      drawMode: "random",
    }
    const { id } = await create()
    sessions.config = { ...CONFIG, sessionDurationMin: 300, maxTeams: 6 }

    await expect(get("group_1", id)).resolves.toMatchObject({
      session: {
        plannedMatches: 5,
        config: { ...CONFIG, changeoverEnabled: true, drawMode: "random" },
      },
    })
  })

  it("tells who follows the new session", async () => {
    const { id } = await create()

    expect(published).toEqual([
      { groupId: "group_1", sessionId: id, changes: ["session"] },
    ])
  })

  it("accepts a date in the past", async () => {
    const startsAt = new Date("2020-01-01T23:00:00Z")

    await expect(create({ startsAt })).resolves.toMatchObject({ startsAt })
  })

  it("is refused while a session is in progress (RN-021)", async () => {
    sessions.given(new Date("2026-12-22T23:00:00Z"), "in_progress")

    await expect(create({ confirmSameDay: true })).rejects.toThrow(
      SessionInProgressError
    )
    expect(sessions.saved).toHaveLength(1)
  })

  it("is refused at the time of another one (RN-030)", async () => {
    sessions.given(TEN)

    await expect(create({ confirmSameDay: true })).rejects.toThrow(
      SessionAlreadyExistsError
    )
    expect(sessions.saved).toHaveLength(1)
  })

  it("needs the confirmation on the day of another one (RN-030)", async () => {
    sessions.given(EIGHT)

    await expect(create()).rejects.toThrow(SessionSameDayError)
    expect(sessions.saved).toHaveLength(1)
    await expect(create({ confirmSameDay: true })).resolves.toMatchObject({
      startsAt: TEN,
    })
  })

  it("asks for the confirmation when two are created at once on the same day", async () => {
    const results = await Promise.allSettled([
      create({ startsAt: EIGHT }),
      create({ startsAt: TEN }),
    ])

    expect(results).toMatchObject([
      { status: "fulfilled" },
      { status: "rejected", reason: { code: "session_same_day" } },
    ])
    expect(sessions.saved).toHaveLength(1)
  })

  it.each([
    ["an unknown venue", { venueId: "other" }, NotFoundError],
    ["an archived venue", { venueId: "old" }, VenueArchivedError],
  ])("is refused in %s", async (_name, input, error) => {
    await expect(create(input)).rejects.toThrow(error)
    expect(sessions.saved).toEqual([])
  })
})

describe("GetSession", () => {
  it("answers the session of the group", async () => {
    const session = sessions.given(TEN)

    await expect(get("group_1", session.id)).resolves.toMatchObject({
      session,
    })
  })

  it.each([
    ["group_2", "session_1"],
    ["group_1", "session_9"],
  ])("does not find in %s the session %s", async (groupId, sessionId) => {
    sessions.given(TEN)

    await expect(get(groupId, sessionId)).rejects.toThrow(NotFoundError)
  })
})

describe("GetCurrentSession", () => {
  const getCurrent = (groupId = "group_1") =>
    new GetCurrentSession(snapshot, sessions, describer, () => now).execute(
      groupId
    )

  it("has no session and no suggestion before the first one", async () => {
    await expect(getCurrent()).resolves.toEqual({
      session: null,
      suggestedStartsAt: null,
      newSession: { plannedMatches: 6, matchDurationMin: 10 },
    })
  })

  it("suggests one week after the last one, apart from the canceled and voided", async () => {
    sessions.given(new Date("2026-12-15T23:00:00Z"), "closed")
    sessions.given(new Date("2026-12-22T23:30:00Z"), "closed")
    sessions.given(new Date("2026-12-23T23:00:00Z"), "canceled")
    sessions.given(new Date("2026-12-24T23:00:00Z"), "voided")

    await expect(getCurrent()).resolves.toMatchObject({
      session: null,
      suggestedStartsAt: new Date("2026-12-29T23:30:00Z"),
    })
  })

  it("never suggests a date that has passed", async () => {
    sessions.given(new Date("2026-12-08T23:30:00Z"), "closed")

    await expect(getCurrent()).resolves.toMatchObject({
      suggestedStartsAt: new Date("2026-12-29T23:30:00Z"),
    })
  })

  it("answers the closest open session", async () => {
    sessions.given(new Date("2026-11-01T23:00:00Z"))
    const tonight = sessions.given(EIGHT, "drawn")

    await expect(getCurrent()).resolves.toMatchObject({
      session: { session: tonight },
    })
    await expect(getCurrent("group_2")).resolves.toMatchObject({
      session: null,
    })
  })

  it("shows the next one over the forgotten one, which stays as it was", async () => {
    const forgotten = sessions.given(new Date("2026-12-28T23:00:00Z"), "drawn")
    await expect(getCurrent()).resolves.toMatchObject({
      session: { session: forgotten },
    })

    const next = sessions.given(new Date("2027-01-04T23:00:00Z"))

    await expect(getCurrent()).resolves.toMatchObject({
      session: { session: next },
    })
    expect(sessions.saved).toEqual([forgotten, next])
  })

  it("follows the configuration of today", async () => {
    sessions.given(EIGHT)
    sessions.config = { ...CONFIG, matchDurationMin: 15 }

    await expect(getCurrent()).resolves.toMatchObject({
      newSession: { plannedMatches: 4, matchDurationMin: 15 },
    })
  })
})

describe("CancelSession (RN-142)", () => {
  const cancel = (sessionId: string, groupId = "group_1") =>
    new CancelSession(sessions, sessions, sessions, () => now, updates).execute(
      {
        groupId,
        sessionId,
      }
    )

  it.each(["preparing", "drawn"] as const)("cancels a %s", async (status) => {
    const session = sessions.given(TEN, status)

    await expect(cancel(session.id)).resolves.toEqual({
      ...session,
      status: "canceled",
    })
    expect(sessions.saved).toMatchObject([{ status: "canceled" }])
    expect(sessions.canceledAt).toEqual(now)
    expect(published).toEqual([
      { groupId: "group_1", sessionId: session.id, changes: ["session"] },
    ])
  })

  it("answers an already canceled one as it is", async () => {
    const session = sessions.given(TEN, "canceled")

    await expect(cancel(session.id)).resolves.toEqual(session)
    expect(sessions.canceledAt).toBeNull()
    expect(published).toEqual([])
  })

  it.each(["in_progress", "closed", "voided"] as const)(
    "refuses a %s, which has had a match",
    async (status) => {
      const { id } = sessions.given(TEN, status)

      await expect(cancel(id)).rejects.toThrow(SessionAlreadyStartedError)
      expect(published).toEqual([])
      expect(sessions.saved).toMatchObject([{ status }])
    }
  )

  it("does not find the session of another group", async () => {
    const { id } = sessions.given(TEN)

    await expect(cancel(id, "group_2")).rejects.toThrow(NotFoundError)
    expect(sessions.saved).toMatchObject([{ status: "preparing" }])
  })

  it("frees the time and the day for another one", async () => {
    const { id } = sessions.given(TEN)
    await cancel(id)

    await expect(create()).resolves.toMatchObject({ startsAt: TEN })
  })
})
