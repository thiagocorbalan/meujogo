import { assertTeamsOfTheSession } from "../field-teams.ts"
import { isPlaying, opponentOf, yieldingTeamOf } from "./finished-match.ts"
import { hasCompletedTwoInARow, longestOnField } from "./time-on-field.ts"
import type {
  FinishedMatch,
  NextMatchReason,
  RotationMode,
  RotationTeam,
} from "./types.ts"
import {
  assertFinishedMatch,
  assertRotationMode,
  assertTeams,
} from "./validation.ts"
import { waitingOrder } from "./waiting-order.ts"

export interface SuggestNextMatchInput {
  readonly mode: RotationMode
  /** Every team of the session, in creation order. */
  readonly teams: readonly RotationTeam[]
  /** In the order they were played. Only 2 teams may have none. */
  readonly matches: readonly FinishedMatch[]
}

interface SuggestedMatch {
  readonly teamAId: string
  readonly teamBId: string
  readonly reason: NextMatchReason
}

export interface NextMatch extends SuggestedMatch {
  /** From the next to play to the last. */
  readonly waitingTeamIds: string[]
}

interface Departure {
  readonly leavingTeamId: string
  readonly reason: NextMatchReason
}

export function suggestNextMatch(input: SuggestNextMatchInput): NextMatch {
  assertInput(input)
  const { mode, teams, matches } = input
  const order = waitingOrder(teams, matches)
  const suggested =
    teams.length === 2
      ? sameTeams(teams, matches)
      : matchAfterRotation(mode, matches, order)
  return {
    ...suggested,
    waitingTeamIds: order.filter(
      (id) => id !== suggested.teamAId && id !== suggested.teamBId
    ),
  }
}

function sameTeams(
  [first, second]: readonly RotationTeam[],
  matches: readonly FinishedMatch[]
): SuggestedMatch {
  const { teamAId, teamBId } = matches.at(-1) ?? {
    teamAId: first.id,
    teamBId: second.id,
  }
  return { teamAId, teamBId, reason: "same_teams" }
}

function matchAfterRotation(
  mode: RotationMode,
  matches: readonly FinishedMatch[],
  order: readonly string[]
): SuggestedMatch {
  const lastMatch = matches[matches.length - 1]
  const { winnerId } = lastMatch
  if (
    mode === "winner_stays" &&
    winnerId !== null &&
    hasCompletedTwoInARow(matches, winnerId)
  ) {
    return matchWithoutWinner(lastMatch, winnerId, order)
  }

  const { leavingTeamId, reason } = departureAfter(mode, matches)
  const [enteringTeamId] = order.filter((id) => !isPlaying(lastMatch, id))
  return {
    teamAId: opponentOf(lastMatch, leavingTeamId),
    teamBId: enteringTeamId,
    reason,
  }
}

/** The loser plays again only when fewer than 2 teams were waiting. */
function matchWithoutWinner(
  lastMatch: FinishedMatch,
  winnerId: string,
  order: readonly string[]
): SuggestedMatch {
  const [teamAId, teamBId] = order.filter((id) => id !== winnerId)
  const loserStays = [teamAId, teamBId].includes(
    opponentOf(lastMatch, winnerId)
  )
  return {
    teamAId,
    teamBId,
    reason: loserStays ? "two_in_a_row" : "both_leave",
  }
}

function departureAfter(
  mode: RotationMode,
  matches: readonly FinishedMatch[]
): Departure {
  const lastMatch = matches[matches.length - 1]
  const { teamAId, teamBId, winnerId } = lastMatch
  const yieldingTeamId = yieldingTeamOf(lastMatch)
  if (matches.length === 1 && yieldingTeamId !== undefined) {
    return {
      leavingTeamId: yieldingTeamId,
      reason: winnerId === null ? "chosen_stays" : "loser_leaves",
    }
  }
  if (mode === "winner_stays" && winnerId !== null) {
    return {
      leavingTeamId: opponentOf(lastMatch, winnerId),
      reason: "winner_stays",
    }
  }
  const completed = [teamAId, teamBId].filter((id) =>
    hasCompletedTwoInARow(matches, id)
  )
  if (completed.length === 1) {
    return { leavingTeamId: completed[0], reason: "two_in_a_row" }
  }
  return { leavingTeamId: longestOnField(matches), reason: "longest_on_field" }
}

function assertInput({ mode, teams, matches }: SuggestNextMatchInput): void {
  assertRotationMode(mode)
  assertTeams(teams, matches.length)
  const teamIds = teams.map(({ id }) => id)
  for (const match of matches) {
    assertTeamsOfTheSession(match, teamIds)
    assertFinishedMatch(match)
  }
  if (matches.length === 0 && teams.length > 2) {
    throw new RangeError("the first match among 3 or more teams is chosen")
  }
  assertChoiceAfterFirstDraw(teams, matches)
}

/** A team formed later does not ask for a choice that nobody had to make. */
function assertChoiceAfterFirstDraw(
  teams: readonly RotationTeam[],
  matches: readonly FinishedMatch[]
): void {
  if (matches.length !== 1 || yieldingTeamOf(matches[0]) !== undefined) return
  const initialTeams = teams.filter(
    ({ matchesBeforeCreation }) => matchesBeforeCreation === 0
  )
  if (initialTeams.length > 2) {
    throw new RangeError(
      "a first match drawn among 3 or more teams needs stayingTeamId"
    )
  }
}
