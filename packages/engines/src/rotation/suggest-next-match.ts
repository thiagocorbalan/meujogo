import { assertTeamsOfTheSession } from "../field-teams.ts"
import { playedIn, opponentOf, yieldingTeamOf } from "./finished-match.ts"
import { hasCompletedTwoInARow, leaverByTimeOnField } from "./time-on-field.ts"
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
  if (matches.length === 1) return matchAfterTheFirst(matches, order)
  switch (mode) {
    case "two_in_a_row":
      return matchByTimeOnField(matches, order)
    case "winner_stays":
      return matchByWinner(matches, order)
  }
}

function matchAfterTheFirst(
  matches: readonly FinishedMatch[],
  order: readonly string[]
): SuggestedMatch {
  const [firstMatch] = matches
  const yieldingTeamId = yieldingTeamOf(firstMatch)
  if (yieldingTeamId === undefined) return matchByTimeOnField(matches, order)
  return replaceTeam(
    firstMatch,
    yieldingTeamId,
    order,
    firstMatch.winnerId === null ? "chosen_stays" : "loser_leaves"
  )
}

function matchByWinner(
  matches: readonly FinishedMatch[],
  order: readonly string[]
): SuggestedMatch {
  const lastMatch = matches[matches.length - 1]
  const { winnerId } = lastMatch
  if (winnerId === null) return matchByTimeOnField(matches, order)
  if (hasCompletedTwoInARow(matches, winnerId)) {
    return matchWithoutWinner(lastMatch, winnerId, order)
  }
  return replaceTeam(
    lastMatch,
    opponentOf(lastMatch, winnerId),
    order,
    "winner_stays"
  )
}

function matchByTimeOnField(
  matches: readonly FinishedMatch[],
  order: readonly string[]
): SuggestedMatch {
  const lastMatch = matches[matches.length - 1]
  const completed = [lastMatch.teamAId, lastMatch.teamBId].filter((id) =>
    hasCompletedTwoInARow(matches, id)
  )
  return completed.length === 1
    ? replaceTeam(lastMatch, completed[0], order, "two_in_a_row")
    : replaceTeam(
        lastMatch,
        leaverByTimeOnField(matches),
        order,
        "longest_on_field"
      )
}

/** The longest wait enters, and who stays becomes Team A. */
function replaceTeam(
  lastMatch: FinishedMatch,
  leavingTeamId: string,
  order: readonly string[],
  reason: NextMatchReason
): SuggestedMatch {
  const [enteringTeamId] = order.filter((id) => !playedIn(lastMatch, id))
  return {
    teamAId: opponentOf(lastMatch, leavingTeamId),
    teamBId: enteringTeamId,
    reason,
  }
}

/** With 3 teams only one is waiting, so the loser plays again. */
function matchWithoutWinner(
  lastMatch: FinishedMatch,
  winnerId: string,
  order: readonly string[]
): SuggestedMatch {
  const waiting = order.filter((id) => !playedIn(lastMatch, id))
  if (waiting.length >= 2) {
    return { teamAId: waiting[0], teamBId: waiting[1], reason: "both_leave" }
  }
  const [teamAId, teamBId] = order.filter((id) => id !== winnerId)
  return { teamAId, teamBId, reason: "two_in_a_row" }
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
