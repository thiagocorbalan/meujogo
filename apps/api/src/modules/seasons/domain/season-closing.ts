import { openingSeason } from "../../../kernel/opening-season.js"
import {
  SeasonWithoutSessionsError,
  SessionInProgressError,
} from "./season-errors.js"
import type { Season } from "./season.js"

/** A session of the season that is not over. */
export interface OpenSession {
  readonly id: string
  readonly status: "preparing" | "drawn" | "in_progress"
}

export type ClosingBlock = "session_in_progress" | "season_without_sessions"

export function closingBlockOf(
  { closedSessions }: Pick<Season, "closedSessions">,
  open: readonly OpenSession[]
): ClosingBlock | null {
  if (open.some(({ status }) => status === "in_progress")) {
    return "session_in_progress"
  }
  return closedSessions === 0 ? "season_without_sessions" : null
}

export function requireClosable(
  season: Pick<Season, "closedSessions">,
  open: readonly OpenSession[]
): void {
  switch (closingBlockOf(season, open)) {
    case "session_in_progress":
      throw new SessionInProgressError()
    case "season_without_sessions":
      throw new SeasonWithoutSessionsError()
    case null:
      return
  }
}

export function notStartedIdsOf(open: readonly OpenSession[]): string[] {
  return open
    .filter(({ status }) => status !== "in_progress")
    .map(({ id }) => id)
}

/** The year or, when the season that closes already has that name, the next one. */
export function suggestedNameOf(currentName: string, now: Date): string {
  const year = openingSeason(now).name
  return currentName === year ? String(Number(year) + 1) : year
}
