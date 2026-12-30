import type { GameSessionStatus } from "@meujogo/shared"

/** Scheduled, and without a match yet. */
export function isUpcoming(status: GameSessionStatus): boolean {
  return status === "preparing" || status === "drawn"
}

/** Still to end, so the tab Jogo can lead to it. */
export function isOpen(status: GameSessionStatus): boolean {
  return isUpcoming(status) || status === "in_progress"
}
