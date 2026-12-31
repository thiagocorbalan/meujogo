import { EXAMPLE_MATCH } from "@meujogo/engines/testing"
import type { MatchTeam } from "@meujogo/shared"
import { lineupSinceStart } from "../../../lineup/lineup-since-start"
import type { ReceivedMatch } from "../match-gateway"

const START = Date.UTC(2026, 10, 10, 23)

const [KEEPER_A, ANA, BIA, , CAIO] = EXAMPLE_MATCH.stays.map(({ playerId }) => playerId) as [
  string,
  string,
  string,
  string,
  string,
]
export const PLAYERS = { KEEPER_A, ANA, BIA, CAIO }

export const idOf = (number: number) => `9a9a9a9a-0000-4000-8000-${String(number).padStart(12, "0")}`

/** The instant that many seconds after the start, by the clock of the server. */
export const second = (elapsed: number) => START + elapsed * 1000
export const instant = (elapsed: number) => new Date(second(elapsed)).toISOString()

function teamOf(id: string, colorName: string, colorHex: string): MatchTeam {
  const stays = EXAMPLE_MATCH.stays.filter(({ teamId }) => teamId === id)
  return {
    id,
    name: `Time ${colorName}`,
    colorName,
    colorHex,
    players: stays.map(({ playerId, role }) => ({
      id: playerId,
      name: playerId,
      nickname: null,
      avatarUrl: null,
      position: role,
      type: "regular",
      elo: 1200,
      isMe: false,
      role,
    })),
  }
}

/** Of 10 minutes, read right at the start with the clock of the device at zero. */
export function exampleMatch(fields: Partial<ReceivedMatch> = {}): ReceivedMatch {
  const teams = fields.teams ?? {
    a: teamOf(EXAMPLE_MATCH.teams.teamAId, "Amarelo", "#F2C200"),
    b: teamOf(EXAMPLE_MATCH.teams.teamBId, "Vermelho", "#D93636"),
  }
  return {
    id: idOf(1),
    number: 1,
    status: "in_progress",
    teams,
    ...lineupSinceStart(teams),
    reservedGoalkeeperIds: [],
    startedAt: instant(0),
    endedAt: null,
    endedBy: null,
    pauses: [],
    events: [],
    voidedEventIds: [],
    undoableEventId: null,
    score: { a: 0, b: 0 },
    durationMin: 10,
    advancingTeamId: null,
    canReopen: false,
    serverNow: instant(0),
    lastFinishedAt: null,
    receivedAtMs: 0,
    receivedAtWallMs: 0,
    ...fields,
  }
}
