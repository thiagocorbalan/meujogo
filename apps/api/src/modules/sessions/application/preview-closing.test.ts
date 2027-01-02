import { describe, expect, it } from "vitest"
import type { GroupRole } from "../../../kernel/group-role.js"
import type { MatchSummary } from "../domain/match.js"
import type { Session, SessionConfig } from "../domain/session.js"
import type { RosterPlayer, RosterTeam } from "./ports/attendance-roster.js"
import { PreviewClosing } from "./preview-closing.js"
import { championIdsOf, type SavedResult } from "./session-result.js"

const REF = { groupId: "racha", sessionId: "tonight" }

const MATCH: MatchSummary = {
  ...{ id: "m1", number: 1, status: "finished", teamAId: "a", teamBId: "b" },
  ...{ advancingTeamId: null, queueTeamId: null },
  ...{ startedAt: new Date(0), endedAt: new Date(1) },
}

const TEAMS = ["a", "b"].map((id, index): RosterTeam => ({
  ...{ id, name: id, colorName: id, colorHex: "#000000" },
  ...{ position: index + 1, matchesBeforeCreation: null },
}))

function sessionOf(
  status: Session["status"],
  goalkeeperMode: SessionConfig["goalkeeperMode"]
): Session {
  return {
    ...{ id: REF.sessionId, startsAt: new Date(0), status },
    ...{ matchFormat: "short", plannedMatches: 1 },
    venue: { id: "arena", name: null, address: null, mapsUrl: null },
    config: {
      ...{ fieldPlayersPerTeam: 3, maxTeams: 3, sessionDurationMin: 60 },
      ...{ matchDurationMin: 10, changeoverEnabled: false, changeoverMin: 2 },
      ...{ goalkeeperMode, rotationMode: "two_in_a_row", eloKFactor: 32 },
      ...{ leftoverPolicy: "rotate_loser", assistsEnabled: true },
      drawMode: "balanced",
    },
  }
}

function playerOf(
  id: string,
  change: Partial<RosterPlayer> = {}
): RosterPlayer {
  return {
    ...{ id, userId: null, name: id, nickname: null, avatarKey: null },
    ...{ type: "regular", elo: 1200, position: "outfield" },
    ...{ registration: "active", answer: "confirmed" },
    ...{ teamId: null, queuePosition: null },
    ...change,
  }
}

interface Night {
  readonly role?: GroupRole
  readonly status?: Session["status"]
  readonly goalkeeperMode?: SessionConfig["goalkeeperMode"]
  readonly players?: readonly RosterPlayer[]
  readonly playedIds?: readonly string[]
  readonly unratedIds?: readonly string[]
  readonly saved?: SavedResult
}

/** Team "a" won the only match by a goal. */
function previewOf({
  role = "admin",
  status = "in_progress",
  goalkeeperMode = "fixed",
  players = [],
  playedIds = players.map(({ id }) => id),
  unratedIds = playedIds,
  saved,
}: Night) {
  return new PreviewClosing(
    { inSnapshot: (work) => work() },
    { find: async () => sessionOf(status, goalkeeperMode) },
    { listMatches: async () => [MATCH] },
    {
      listStays: async () =>
        playedIds.map((playerId) => ({
          ...{ matchId: "m1", playerId, teamId: "a", enteredAtS: 0 },
          role: "outfield",
        })),
      listUnratedIds: async () => new Set(unratedIds),
    },
    { read: async () => ({ players, teams: TEAMS }) },
    {
      listScoringEvents: async () =>
        new Map([["m1", [{ type: "goal", teamId: "a" }]]]),
    },
    { findResult: async () => saved ?? null }
  ).execute({ ...REF, role })
}

const SAVED: SavedResult = {
  closedAt: new Date(2),
  elo: [],
  standings: [
    {
      ...{ teamId: "b", position: 1, points: 1, matches: 1, isChampion: true },
      ...{ wins: 0, draws: 1, losses: 0 },
      ...{ goalsFor: 0, goalsAgainst: 0, goalDifference: 0 },
    },
  ],
}

describe("PreviewClosing", () => {
  it("works out the standings while the session is not closed", async () => {
    const { standings } = await previewOf({})

    expect(championIdsOf(standings)).toEqual(["a"])
  })

  it("answers the saved standings of a closed one, whatever the events say", async () => {
    const { standings } = await previewOf({ status: "closed", saved: SAVED })

    expect(standings).toEqual(SAVED.standings)
  })
})

describe("who is not rated yet (RN-221)", () => {
  const closed = { status: "closed", saved: SAVED } as const

  async function unratedIn(night: Night) {
    const { unratedPlayers } = await previewOf(night)
    return unratedPlayers?.map(({ id }) => id)
  }

  it("is who played and was not rated, by name", async () => {
    const night: Night = {
      players: ["ana", "bia", "caio", "duda"].map((id) => playerOf(id)),
      playedIds: ["caio", "bia", "ana"],
      unratedIds: ["ana", "caio", "duda"],
    }

    await expect(unratedIn(night)).resolves.toEqual(["ana", "caio"])
    await expect(unratedIn({ ...night, ...closed })).resolves.toEqual([
      "ana",
      "caio",
    ])
  })

  it("leaves out who is inactive, and not who is injured", async () => {
    const players = [
      playerOf("ana", { registration: "inactive" }),
      playerOf("bia", { registration: "injured" }),
    ]

    await expect(unratedIn({ players })).resolves.toEqual(["bia"])
  })

  it.each([
    ["fixed", []],
    ["per_team", []],
    ["none", ["ana"]],
  ] as const)(
    "with the strategy %s of the session, counts the goalkeepers %j",
    async (goalkeeperMode, expected) => {
      const players = [playerOf("ana", { position: "goalkeeper" })]

      await expect(unratedIn({ players, goalkeeperMode })).resolves.toEqual(
        expected
      )
    }
  )

  it.each([
    ["owner", ["ana"]],
    ["admin", ["ana"]],
    ["moderator", undefined],
  ] as const)("tells the %s %j", async (role, expected) => {
    const night = { role, players: [playerOf("ana")] }

    await expect(unratedIn(night)).resolves.toEqual(expected)
    await expect(unratedIn({ ...night, ...closed })).resolves.toEqual(expected)
  })
})
