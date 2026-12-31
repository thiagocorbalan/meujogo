import type { GameSessionStatus, Session, SessionMatch } from "@meujogo/shared"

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

/** The one that is played or waits for the tiebreak: there is never another next to it. */
export function openMatchOf({ matches }: Session): SessionMatch | undefined {
  return matches.find(({ status }) => status !== "finished")
}
