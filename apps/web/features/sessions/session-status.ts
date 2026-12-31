import type { GameSessionStatus, GroupRole, Session, SessionMatch } from "@meujogo/shared"
import { isAdminRole } from "../group-shell/roles"

/** Scheduled, and without a match yet. */
export function isUpcoming(status: GameSessionStatus): boolean {
  return status === "preparing" || status === "drawn"
}

/** Still to end, so the tab Jogo can lead to it. */
export function isOpen(status: GameSessionStatus): boolean {
  return isUpcoming(status) || status === "in_progress"
}

/** Whether nothing holds the closing but the role of who asks. */
export function canClose(session: Session): boolean {
  return session.status === "in_progress" && !openMatchOf(session)
}

/** Before the last match, only the admin closes it. */
export function isHeldForAdmin({ matches, plannedMatches }: Session, role: GroupRole): boolean {
  return !isAdminRole(role) && matches.length < plannedMatches
}

/** The one that is played or waits for the tiebreak: there is never another next to it. */
export function openMatchOf({ matches }: Session): SessionMatch | undefined {
  return matches.find(({ status }) => status !== "finished")
}
