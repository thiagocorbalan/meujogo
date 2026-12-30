import { groupTied, withPositions } from "./shared-positions.ts"
import { recordOf } from "./team-record.ts"
import type { Participation, ScorerMatch } from "./types.ts"
import {
  assertParticipations,
  assertScorerMatches,
  assertScorersPlayed,
} from "./validation.ts"

/** A penalty is a goal like any other. */
export interface ScorerGoal {
  readonly playerId: string
  readonly isOwnGoal: boolean
  readonly isVoided: boolean
}

/** Goals and participations come only from the matches received. */
export interface RankScorersInput {
  /** Only the finished ones. */
  readonly matches: readonly ScorerMatch[]
  readonly participations: readonly Participation[]
  readonly goals: readonly ScorerGoal[]
}

interface ScorerRecord {
  readonly playerId: string
  readonly goals: number
  readonly matches: number
  readonly wins: number
}

export interface ScorerStanding extends ScorerRecord {
  /** Tied scorers share it, and the next one skips: 1, 1, 3. */
  readonly position: number
}

export function rankScorers({
  matches,
  participations,
  goals,
}: RankScorersInput): ScorerStanding[] {
  assertScorerMatches(matches)
  assertParticipations(participations, matches)
  const goalsOf = countGoals(goals)
  assertScorersPlayed([...goalsOf.keys()], participations)

  const records = [...goalsOf]
    .map(([playerId, count]) => ({
      playerId,
      goals: count,
      ...matchesAndWinsOf(playerId, matches, participations),
    }))
    .sort(byPlayerId)
  return withPositions(groupTied(records, compareScorers))
}

function countGoals(goals: readonly ScorerGoal[]): Map<string, number> {
  const goalsOf = new Map<string, number>()
  for (const { playerId, isOwnGoal, isVoided } of goals) {
    if (isOwnGoal || isVoided) continue
    goalsOf.set(playerId, (goalsOf.get(playerId) ?? 0) + 1)
  }
  return goalsOf
}

function matchesAndWinsOf(
  playerId: string,
  matches: readonly ScorerMatch[],
  participations: readonly Participation[]
): Pick<ScorerRecord, "matches" | "wins"> {
  const own = participations.filter((one) => one.playerId === playerId)
  let played = 0
  let wins = 0
  for (const match of matches) {
    const teamId = firstTeamIn(own.filter((one) => one.matchId === match.id))
    if (teamId === undefined) continue
    played += 1
    wins += recordOf(teamId, [match]).wins
  }
  return { matches: played, wins }
}

/** The team that gives the result to who played for both in the same match. */
function firstTeamIn(
  participations: readonly Participation[]
): string | undefined {
  return [...participations].sort(byEntry).at(0)?.teamId
}

function byEntry(one: Participation, other: Participation): number {
  // The id makes two entries at the same second independent of the data order.
  return (
    one.enteredAtS - other.enteredAtS || compareIds(one.teamId, other.teamId)
  )
}

function byPlayerId(one: ScorerRecord, other: ScorerRecord): number {
  return compareIds(one.playerId, other.playerId)
}

function compareIds(one: string, other: string): number {
  if (one === other) return 0
  return one < other ? -1 : 1
}

function compareScorers(one: ScorerRecord, other: ScorerRecord): number {
  return (
    other.goals - one.goals ||
    one.matches - other.matches ||
    other.wins - one.wins
  )
}
