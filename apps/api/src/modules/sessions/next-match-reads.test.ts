import { expect, it } from "vitest"
import { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import { ReadLog } from "../../testing/read-log.js"
import { BetweenMatchesReader } from "./application/between-matches.js"
import { GetNextMatch } from "./application/get-next-match.js"

const NOW = new Date("2026-12-29T23:10:00Z")
const ref = { groupId: "group_1", sessionId: "tonight" }

const teamOf = (id: string, position: number) => ({
  ...{ id, sessionId: "tonight", position },
  ...{ name: id, colorName: id, colorHex: "#1C1426" },
})

/** Yellow and red drew the first match, and the only player in the queue makes a team. */
function betweenMatches(): InMemoryAttendance {
  const store = new InMemoryAttendance()
  store.tables.sessions = [
    {
      ...{ id: "tonight", groupId: "group_1", status: "in_progress" },
      ...{ startsAt: NOW, matchFormat: "short", plannedMatches: 6 },
      venue: { id: "venue_1", name: null, address: null, mapsUrl: null },
      config: {
        ...{ fieldPlayersPerTeam: 1, maxTeams: 3 },
        ...{ sessionDurationMin: 60, matchDurationMin: 10 },
        ...{ changeoverEnabled: false, changeoverMin: 2 },
        ...{ goalkeeperMode: "fixed", rotationMode: "two_in_a_row" },
        ...{ leftoverPolicy: "rotate_loser", assistsEnabled: true },
        ...{ drawMode: "balanced", eloKFactor: 32 },
      },
    },
  ]
  store.tables.teams = [teamOf("yellow", 1), teamOf("red", 2)]
  store.tables.matches = [
    {
      ...{ ...ref, id: "match_1", number: 1, status: "finished" },
      ...{ teamAId: "yellow", teamBId: "red", advancingTeamId: null },
      ...{ startedAt: NOW, endedAt: NOW, pauses: [] },
    },
  ]
  store.tables.players = [
    {
      ...{ id: "ana", groupId: "group_1", userId: null, name: "Ana" },
      ...{ nickname: null, avatarKey: null, position: "outfield" },
      ...{ type: "regular", elo: 1200, registration: "active" },
      ...{ skill: "medium", pace: "medium", fieldPosition: "midfield" },
    },
  ]
  store.tables.answers = [
    {
      ...{ ...ref, playerId: "ana", status: "queued" },
      ...{ queuePosition: 1, changedBy: "ana" },
    },
  ]
  return store
}

it("reads everything in one snapshot, and the clock before it", async () => {
  const log = new ReadLog()
  const store = log.noting(betweenMatches())
  const useCase = new GetNextMatch(
    log.snapshot,
    store,
    new BetweenMatchesReader(store, store, store, store),
    store,
    store,
    log.clockAt(NOW)
  )

  await useCase.execute({ ...ref, role: "moderator" })

  const { steps } = log
  expect(steps.slice(0, 3)).toEqual(["now", "snapshot", "find"])
  expect(steps.slice(3, -1).toSorted()).toEqual([
    "listMatches",
    "listMoves",
    "listScoringEvents",
    "read",
    "readSetup",
    "readVestSet",
  ])
  expect(steps.at(-1)).toBe("over")
})
