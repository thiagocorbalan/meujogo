import { sessionSchema } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import {
  ANOTHER_SESSION,
  NOON,
  SessionsNight,
  TONIGHT,
  UNKNOWN_ID,
} from "../../testing/sessions-night.js"

const NOT_AVAILABLE = { status: 409, body: { code: "player_not_available" } }

let night: SessionsNight
let store: InMemoryAttendance
let teamIds: string[]
let keepers: string[]
let ana: string
let bia: string
let queued: string
let outsider: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  store = night.store
  ;({ teamIds, keepers, queued } = night.drawTeams())
  await night.play(teamIds, teamIds[0])
  ;[ana = ""] = teamOf(0)
  ;[bia = ""] = teamOf(2)
  outsider = night.register("Outsider")
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const teamOf = (index: number) => night.membersOf(String(teamIds[index]))

interface Exchange {
  outPlayerId?: string
  inPlayerId?: string | undefined
  teamId?: string | null
  reason?: string
}

const change = (exchange: Exchange = {}, account = "mila", where = {}) =>
  night.send(
    account,
    "POST",
    "/substitutions",
    {
      ...{ outPlayerId: ana, inPlayerId: queued, teamId: teamIds[0] },
      ...{ reason: "none", ...exchange },
    },
    where
  )

describe("a change between two matches (RN-082)", () => {
  it.each([
    ["queue", () => queued, () => [ana]],
    ["group", () => outsider, () => [queued, ana]],
  ])(
    "from the %s gives the team, and the end of the queue",
    async (_from, entering, queue) => {
      const { status, body } = await change({ inPlayerId: entering() })

      expect(status).toBe(200)
      expect(sessionSchema.parse(body)).toEqual(body)
      expect(teamOf(0)).toContain(entering())
      expect(teamOf(0)).not.toContain(ana)
      expect(night.queue()).toEqual(queue())
      expect(store.tables.events).toHaveLength(1)
      expect(store.tables.participations).toHaveLength(6)
    }
  )

  it("with another team, repeated, does not change them back", async () => {
    expect((await change({ inPlayerId: bia })).status).toBe(200)
    expect(teamOf(0)).toContain(bia)
    expect(teamOf(2)).toContain(ana)

    const before = structuredClone(store.tables)
    await expect(change({ inPlayerId: bia })).resolves.toMatchObject(
      NOT_AVAILABLE
    )
    expect(store.tables).toEqual(before)
  })

  it.each([
    ["none", 0],
    ["injury", 1],
  ])(
    "locks the games that have not started only for an injury (%s)",
    async (reason, times) => {
      const lock = vi.spyOn(store, "lockWithNotStarted")
      expect((await change({ reason })).status).toBe(200)
      expect(lock).toHaveBeenCalledTimes(times)
    }
  )

  it.each([
    ["nobody in the place", () => undefined, 2],
    ["somebody of the queue", () => queued, 3],
    ["somebody of the team that waits", () => bia, 3],
  ])("takes out who is hurt, with %s", async (_what, entering, size) => {
    night.schedule(ANOTHER_SESSION)
    night.answered(ana, "confirmed", { sessionId: ANOTHER_SESSION })

    const inPlayerId = entering()
    const { status } = await change({ inPlayerId, reason: "injury" })

    expect(status).toBe(200)
    expect(teamOf(0)).toHaveLength(size)
    expect(teamOf(0)).not.toContain(ana)
    expect(night.registrationOf(ana)).toBe("injured")
    expect(night.answerOf(ana)).toBe("injured")
    expect(night.answerOf(ana, ANOTHER_SESSION)).toBe("injured")
    expect(store.tables.injuries).toMatchObject([
      { playerId: ana, sessionId: TONIGHT, injuredAt: NOON },
    ])
  })

  it("takes out a goalkeeper who is hurt, and frees the goal", async () => {
    const [first = "", second = ""] = keepers
    store.tables.setups = [
      {
        ...{ groupId: "racha", sessionId: TONIGHT },
        firstMatch: {
          teamAId: String(teamIds[0]),
          teamBId: String(teamIds[1]),
        },
        goalkeepers: [
          { slot: { side: "a" }, playerId: first },
          { slot: { side: "b" }, playerId: second },
        ],
      },
    ]
    const hurt = { outPlayerId: first, inPlayerId: undefined, teamId: null }

    expect((await change({ ...hurt, reason: "injury" })).status).toBe(200)

    expect(night.registrationOf(first)).toBe("injured")
    expect(store.tables.setups[0]?.goalkeepers).toEqual([
      { slot: { side: "b" }, playerId: second },
    ])
  })

  it("forgets who would stand in for a goalkeeper of the line", async () => {
    const [, stays = ""] = teamOf(0)
    const setup = {
      ...{ groupId: "racha", sessionId: TONIGHT },
      firstMatch: { teamAId: String(teamIds[0]), teamBId: String(teamIds[1]) },
    }
    const slot = { side: "a" as const }
    store.tables.setups = [
      {
        ...setup,
        goalkeepers: [{ slot, playerId: stays, replacementId: queued }],
      },
    ]
    await change()
    expect(store.tables.setups[0]?.goalkeepers).toEqual([])
  })
})

describe("what is refused between two matches", () => {
  it.each<[string, () => Exchange, string]>([
    [
      "who is no longer in the team",
      () => ({ teamId: teamIds[1] ?? "" }),
      "player_not_available",
    ],
    [
      "somebody of the same team",
      () => ({ inPlayerId: teamOf(0)[1] }),
      "player_not_available",
    ],
    [
      "who does not exist",
      () => ({ inPlayerId: UNKNOWN_ID }),
      "player_not_available",
    ],
    [
      "who is hurt",
      () => ({ inPlayerId: night.register("H", { registration: "injured" }) }),
      "player_not_available",
    ],
    [
      "who only waits in the queue as who leaves",
      () => ({
        outPlayerId: queued,
        inPlayerId: undefined,
        teamId: null,
        reason: "injury",
      }),
      "player_not_available",
    ],
    [
      "a goalkeeper for the line",
      () => ({ inPlayerId: keepers[0] }),
      "second_goalkeeper",
    ],
  ])("%s", async (_what, exchange, code) => {
    const request = exchange()
    const before = structuredClone(store.tables)
    await expect(change(request)).resolves.toMatchObject({
      status: 409,
      body: { code },
    })
    expect(store.tables).toEqual(before)
  })

  it("while a match is played, or out of the session", async () => {
    await night.send("mila", "POST", "/matches", {
      ...{ teamAId: teamIds[0], teamBId: teamIds[2] },
    })
    await expect(change()).resolves.toMatchObject({
      ...{ status: 409, body: { code: "match_in_progress" } },
    })
    night.turnInto("closed")
    await expect(change()).resolves.toMatchObject({
      ...{ status: 409, body: { code: "invalid_transition" } },
    })
  })

  it("is only for who operates the session, in its own group", async () => {
    night.schedule(ANOTHER_SESSION, { groupId: "other", status: "in_progress" })
    const before = structuredClone(store.tables)
    for (const [account, status] of [
      ["", 401],
      ["stranger", 404],
      ["pedro", 403],
      ["visitor", 403],
    ] as const) {
      expect((await change({}, account)).status).toBe(status)
    }
    for (const where of [
      { slug: "other" },
      { sessionId: ANOTHER_SESSION },
      { sessionId: UNKNOWN_ID },
    ]) {
      expect((await change({}, "ana", where)).status).toBe(404)
    }
    expect(store.tables).toEqual(before)
  })
})
