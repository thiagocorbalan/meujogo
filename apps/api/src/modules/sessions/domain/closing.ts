import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import {
  MatchInProgressError,
  OnlyAdminBeforeLimitError,
} from "./match-errors.js"
import { openMatchOf, type MatchSummary } from "./match.js"
import { SessionNotClosedError } from "./session-errors.js"
import { requireTransition } from "./session-status.js"
import type { Session } from "./session.js"

/** One that is already closed has nothing to require: it answers what was saved. */
export function requireClosable(
  role: GroupRole,
  { status, plannedMatches }: Pick<Session, "status" | "plannedMatches">,
  matches: readonly MatchSummary[]
): void {
  requireTransition(status, "closed")
  if (openMatchOf(matches)) throw new MatchInProgressError()
  if (matches.length < plannedMatches && !hasMinimumRole(role, "admin")) {
    throw new OnlyAdminBeforeLimitError()
  }
}

/** What only exists once the night is over, as the ranking and the photo of the champion. */
export function requireClosed({ status }: Pick<Session, "status">): void {
  if (status !== "closed") throw new SessionNotClosedError()
}
