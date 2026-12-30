import { firstTeamIn } from "../first-team-in.ts"
import type { GoalkeeperMode } from "../goalkeepers/types.ts"
import { recordOf } from "../standings/team-record.ts"
import { sumInAnyOrder } from "./sum-in-any-order.ts"
import type { EloMatch, EloParticipation } from "./types.ts"

/** The points between two players that make the favorite win 10 of 11. */
const ELO_SCALE = 400

export interface MatchDeltasInput {
  readonly kFactor: number
  readonly goalkeeperMode: GoalkeeperMode
  readonly eloOf: ReadonlyMap<string, number>
}

interface RatedPlayer {
  readonly playerId: string
  readonly teamId: string
  readonly elo: number
}

/** What the match gives to each player it counts for. */
export function matchDeltas(
  match: EloMatch,
  { kFactor, goalkeeperMode, eloOf }: MatchDeltasInput
): Map<string, number> {
  const rated = ratedPlayersOf(match.participations, goalkeeperMode, eloOf)
  return new Map(
    rated.map(({ playerId, teamId, elo }) => {
      const opponents = rated.filter((other) => other.teamId !== teamId)
      if (opponents.length === 0) return [playerId, 0]
      const expected = expectedScore(elo, averageElo(opponents))
      return [playerId, kFactor * (actualScore(teamId, match) - expected)]
    })
  )
}

function ratedPlayersOf(
  participations: readonly EloParticipation[],
  goalkeeperMode: GoalkeeperMode,
  eloOf: ReadonlyMap<string, number>
): RatedPlayer[] {
  return [...eloOf].flatMap(([playerId, elo]) => {
    const own = participations.filter((one) => one.playerId === playerId)
    const teamId = firstTeamIn(own)
    if (teamId === undefined || !isRated(own, goalkeeperMode)) return []
    return [{ playerId, teamId, elo }]
  })
}

function isRated(
  own: readonly EloParticipation[],
  goalkeeperMode: GoalkeeperMode
): boolean {
  return (
    goalkeeperMode !== "fixed" || own.some(({ role }) => role === "outfield")
  )
}

function averageElo(players: readonly RatedPlayer[]): number {
  return sumInAnyOrder(players.map(({ elo }) => elo)) / players.length
}

function expectedScore(elo: number, opponentElo: number): number {
  return 1 / (1 + 10 ** ((opponentElo - elo) / ELO_SCALE))
}

function actualScore(teamId: string, match: EloMatch): number {
  const { wins, draws } = recordOf(teamId, [match])
  return wins + draws / 2
}
