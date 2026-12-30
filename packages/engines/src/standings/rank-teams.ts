import { assertUniqueIds } from "../validation.ts"
import { groupTied, withPositions } from "./shared-positions.ts"
import { recordOf, type TeamRecord } from "./team-record.ts"
import type { MatchScore } from "./types.ts"
import { assertMatchScore } from "./validation.ts"

export interface RankTeamsInput {
  /** Every team of the session. Tied teams come out in this order. */
  readonly teamIds: readonly string[]
  /** Only the finished ones. */
  readonly matches: readonly MatchScore[]
}

export interface TeamStanding extends TeamRecord {
  /** Tied teams share it, and the next one skips: 1, 1, 3. */
  readonly position: number
  readonly isChampion: boolean
}

export function rankTeams({
  teamIds,
  matches,
}: RankTeamsInput): TeamStanding[] {
  assertUniqueIds(
    "teamIds",
    teamIds.map((id) => ({ id }))
  )
  for (const match of matches) assertMatchScore(match, teamIds)

  const records = teamIds.map((teamId) => recordOf(teamId, matches))
  const groups = groupTied(records, compareRecords).flatMap((tied) =>
    splitByHeadToHead(tied, matches)
  )
  return withPositions(groups).map((standing) => ({
    ...standing,
    isChampion: matches.length > 0 && standing.position === 1,
  }))
}

function compareRecords(one: TeamRecord, other: TeamRecord): number {
  return comparePointsAndDifference(one, other) || other.goalsFor - one.goalsFor
}

function comparePointsAndDifference(
  one: TeamRecord,
  other: TeamRecord
): number {
  return other.points - one.points || other.goalDifference - one.goalDifference
}

/** Counts only once: whoever is still equal afterwards stays tied. */
function splitByHeadToHead(
  tied: readonly TeamRecord[],
  matches: readonly MatchScore[]
): TeamRecord[][] {
  const tiedIds = new Set(tied.map(({ teamId }) => teamId))
  const matchesAmongThem = matches.filter(
    ({ teamAId, teamBId }) => tiedIds.has(teamAId) && tiedIds.has(teamBId)
  )
  const candidates = tied.map((record) => ({
    record,
    headToHead: recordOf(record.teamId, matchesAmongThem),
  }))
  return groupTied(candidates, (one, other) =>
    comparePointsAndDifference(one.headToHead, other.headToHead)
  ).map((group) => group.map(({ record }) => record))
}
