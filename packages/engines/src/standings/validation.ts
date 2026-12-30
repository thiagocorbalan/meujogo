import {
  assertDifferentTeams,
  assertTeamsOfTheSession,
} from "../field-teams.ts"
import { assertIntegerAtLeast, assertUniqueIds } from "../validation.ts"
import type { MatchScore, Participation, ScorerMatch } from "./types.ts"

export function assertMatchScore(
  match: MatchScore,
  teamIds: readonly string[]
): void {
  assertTeamsOfTheSession(match, teamIds)
  assertGoals(match)
}

export function assertScorerMatches(matches: readonly ScorerMatch[]): void {
  assertUniqueIds("matches", matches)
  for (const match of matches) {
    assertDifferentTeams(match)
    assertGoals(match)
  }
}

export function assertParticipations(
  participations: readonly Participation[],
  matches: readonly ScorerMatch[]
): void {
  const matchById = new Map(matches.map((match) => [match.id, match]))
  for (const { matchId, playerId, teamId, enteredAtS } of participations) {
    const match = matchById.get(matchId)
    if (!match) {
      throw new RangeError(`participation in an unknown match: ${matchId}`)
    }
    if (teamId !== match.teamAId && teamId !== match.teamBId) {
      throw new RangeError(`${teamId} is not a team of match ${matchId}`)
    }
    assertIntegerAtLeast(`enteredAtS of ${playerId}`, enteredAtS, 0)
  }
}

export function assertScorersPlayed(
  scorerIds: readonly string[],
  participations: readonly Participation[]
): void {
  const playerIds = new Set(participations.map(({ playerId }) => playerId))
  for (const scorerId of scorerIds) {
    if (!playerIds.has(scorerId)) {
      throw new RangeError(`scorer without a match: ${scorerId}`)
    }
  }
}

function assertGoals({ goalsA, goalsB }: MatchScore): void {
  assertIntegerAtLeast("goalsA", goalsA, 0)
  assertIntegerAtLeast("goalsB", goalsB, 0)
}
