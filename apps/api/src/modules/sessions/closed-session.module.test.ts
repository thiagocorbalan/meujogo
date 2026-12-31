import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { eventIdOf } from "../../testing/running-match.js"
import { NOON, SessionsNight } from "../../testing/sessions-night.js"

let night: SessionsNight

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

/** A night of one match, already closed. */
async function closedNight() {
  const { store } = night
  const { teamIds, keepers, queued } = night.drawTeams()
  const [teamAId = "", teamBId = ""] = teamIds
  const matchId = await night.play([teamAId, teamBId], teamAId)
  const { status } = await night.send("ana", "POST", "/close")
  expect(status).toBe(200)
  store.published = []
  return {
    ...{ teamAId, teamBId, queued, keepers, matchId },
    playerId: String(night.membersOf(teamAId)[0]),
    mateId: String(night.membersOf(teamAId)[1]),
    goalId: String(store.tables.events[0]?.event.clientEventId),
  }
}

type Closed = Awaited<ReturnType<typeof closedNight>>
type Request = [method: string, path: string, body?: object]

const seen = { clientEventId: eventIdOf(9), playedS: 0, seenPauses: [] }
const slot = { side: "a" }

describe("a session that is closed", () => {
  it.each<[string, string, (closed: Closed) => Request]>([
    [
      "an answer",
      "invalid_transition",
      ({ playerId }) => [
        ...(["PUT", `/attendance/${playerId}`] as const),
        { status: "declined" },
      ],
    ],
    [
      "a promotion",
      "invalid_transition",
      ({ queued: playerId, teamAId: teamId }) => [
        ...(["POST", "/queue/promote", { playerId, teamId }] as const),
      ],
    ],
    [
      "a new start",
      "invalid_transition",
      ({ teamAId, teamBId }) => ["POST", "/matches", { teamAId, teamBId }],
    ],
    [
      "a pause",
      "match_not_running",
      ({ matchId }) => [
        ...(["POST", `/matches/${matchId}/pause`] as const),
        { clientEventId: eventIdOf(9), playedS: 0 },
      ],
    ],
    [
      "a goal",
      "match_not_running",
      ({ matchId, playerId }) => [
        ...(["POST", `/matches/${matchId}/events`] as const),
        { ...seen, type: "goal", isPenalty: false, playerId },
      ],
    ],
    [
      "an assist",
      "invalid_transition",
      ({ matchId, goalId, mateId: assistPlayerId }) => [
        ...(["PUT", `/matches/${matchId}/events/${goalId}/assist`] as const),
        { assistPlayerId },
      ],
    ],
    [
      "an undoing",
      "not_last_event",
      ({ matchId, goalId }) => [
        "DELETE",
        `/matches/${matchId}/events/last?clientEventId=${goalId}`,
      ],
    ],
    [
      "a late goal",
      "session_closed",
      ({ matchId, playerId }) => [
        ...(["POST", `/matches/${matchId}/events/late`] as const),
        {
          ...{ clientEventId: eventIdOf(9), playerId, assistPlayerId: null },
          ...{ isPenalty: false, isOwnGoal: false },
        },
      ],
    ],
    [
      "a corrected goal",
      "session_closed",
      ({ matchId, goalId, mateId: playerId }) => [
        ...(["PATCH", `/matches/${matchId}/events/${goalId}`] as const),
        {
          ...{ type: "goal", clientEventId: eventIdOf(9), playerId },
          isPenalty: false,
        },
      ],
    ],
    [
      "a voided goal",
      "session_closed",
      ({ matchId, goalId }) => [
        "DELETE",
        `/matches/${matchId}/events/${goalId}`,
      ],
    ],
    [
      "a substitution in the match",
      "match_not_running",
      ({ matchId, playerId: outPlayerId, queued: inPlayerId }) => [
        ...(["POST", `/matches/${matchId}/substitutions`] as const),
        {
          ...{ ...seen, outPlayerId, inPlayerId },
          ...{ reason: "none", type: "permanent" },
        },
      ],
    ],
    [
      "a substitution between matches",
      "invalid_transition",
      ({ playerId, queued: inPlayerId, teamAId: teamId }) => [
        ...(["POST", "/substitutions"] as const),
        { outPlayerId: playerId, inPlayerId, teamId, reason: "none" },
      ],
    ],
    [
      "another goalkeeper",
      "invalid_transition",
      ({ keepers: [outPlayerId, inPlayerId], teamAId, teamBId }) => [
        ...(["POST", "/goalkeeper-changes"] as const),
        {
          ...{ clientEventId: eventIdOf(9), slot, outPlayerId, inPlayerId },
          nextMatch: { teamAId, teamBId },
        },
      ],
    ],
    [
      "a tiebreak",
      "not_awaiting_tiebreak",
      ({ matchId, teamAId: teamId }) => [
        ...(["POST", `/matches/${matchId}/tiebreak`] as const),
        { action: "advance", teamId, endedAt: NOON.toISOString() },
      ],
    ],
    [
      "a new team",
      "invalid_transition",
      ({ queued }) => [
        ...(["POST", "/teams"] as const),
        {
          vest: { name: "Azul", hex: "#0000FF" },
          ...{ position: 4, enteringPlayerIds: [queued] },
        },
      ],
    ],
  ])("refuses %s with %s", async (_, code, requestOf) => {
    const closed = await closedNight()
    const saved = structuredClone(night.store.tables)

    const [method, path, body] = requestOf(closed)
    const response = await night.send("ana", method, path, body)

    expect(response).toMatchObject({ status: 409, body: { code } })
    expect(night.store.tables).toEqual(saved)
    expect(night.store.published).toEqual([])
  })

  it.each([
    ["leaving", "rotation"],
    ["queue_team", "queue-team"],
  ])("refuses the rotation that awaited %s", async (step, path) => {
    const { teamIds, queued } = night.drawTeams({}, 2)
    const [teamId = "", other = ""] = teamIds
    const winner = step === "leaving" ? other : undefined
    const matchId = await night.play(teamIds, winner)
    const awaited = await night.send("ana", "GET", "/next-match")
    expect(awaited.body).toMatchObject({ step })
    await night.send("ana", "POST", "/close")
    const saved = structuredClone(night.store.tables)

    const response = await night.send(
      ...(["ana", path === "rotation" ? "POST" : "PUT"] as const),
      `/matches/${matchId}/${path}`,
      path === "rotation"
        ? {
            leavingPlayerIds: night.membersOf(teamId).slice(0, 1),
            enteringPlayerIds: [queued],
          }
        : { teamId, currentTeamId: null }
    )

    expect(response).toMatchObject({
      status: 409,
      body: { code: "invalid_transition" },
    })
    expect(night.store.tables).toEqual(saved)
  })
})
