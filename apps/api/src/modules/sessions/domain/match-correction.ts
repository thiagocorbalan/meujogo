import { NotLastEventError, SessionClosedError } from "./match-errors.js"
import { statusAfterEnd, type MatchSummary, type Score } from "./match.js"
import type { SessionStatus } from "./session-status.js"

export interface EventHistory {
  readonly clientEventId: string
  /** The account, or `null` when it was deleted. */
  readonly recordedBy: string | null
  readonly isVoided: boolean
  readonly voidedBy: string | null
  /** The event that it corrects, or `null` when it is not a correction. */
  readonly replaces: string | null
}

/**
 * The last event that the account recorded, while it can be undone. Once that one is
 * voided, whoever voided it, there is no other to undo until the account records again.
 */
export function undoableEventIdOf(
  { endedAt }: Pick<MatchSummary, "endedAt">,
  events: readonly EventHistory[],
  userId: string
): string | null {
  if (endedAt !== null) return null
  const last = events.findLast(
    ({ recordedBy, replaces }) => recordedBy === userId && replaces === null
  )
  return last && !last.isVoided ? last.clientEventId : null
}

type EventVoiding = Pick<EventHistory, "isVoided" | "voidedBy">

export function wasVoidedBy(
  userId: string,
  { isVoided, voidedBy }: EventVoiding
): boolean {
  return isVoided && voidedBy === userId
}

/** One that somebody else voided is no longer the last event of anybody. */
export function requireNotVoided({
  isVoided,
}: Pick<EventVoiding, "isVoided">): void {
  if (isVoided) throw new NotLastEventError()
}

export function requireOpenToCorrect(status: SessionStatus): void {
  if (status !== "in_progress") throw new SessionClosedError()
}

export interface CorrectedMatch {
  readonly match: MatchSummary
  /** Of the whole session. */
  readonly matches: readonly Pick<MatchSummary, "number">[]
  readonly teamCount: number
  readonly before: Score
  readonly after: Score
}

/**
 * Who stays when a correction leaves a finished match in a draw that would have asked for
 * a choice: the team that had won, which was already the one to stay. `null` when there is
 * nothing to choose, or it was already chosen or played.
 */
export function advancingAfterCorrection({
  match,
  matches,
  teamCount,
  before,
  after,
}: CorrectedMatch): string | null {
  const asksForChoice =
    statusAfterEnd(match.number, teamCount, after) === "awaiting_tiebreak"
  const hasNextMatch = matches.some(({ number }) => number > match.number)
  if (!asksForChoice || hasNextMatch || match.advancingTeamId !== null) {
    return null
  }
  if (before.a === before.b) return null
  return before.a > before.b ? match.teamAId : match.teamBId
}
