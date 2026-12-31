import { MatchLimitReachedError } from "./match-errors.js"
import {
  QueueTooShortError,
  TeamAlreadyFormedError,
  TeamLimitReachedError,
} from "./rotation-errors.js"
import { InvalidTransitionError } from "./session-errors.js"
import type { Session } from "./session.js"

export interface NewTeamSituation {
  readonly session: Pick<Session, "status" | "plannedMatches" | "config">
  readonly matchCount: number
  readonly teamCount: number
  /** Who can enter a team now. */
  readonly queuedPlayers: number
}

/** A team formed after the last match would never play. */
export function hasMatchToCome({
  session: { status, plannedMatches },
  matchCount,
}: NewTeamSituation): boolean {
  return status === "in_progress" && matchCount < plannedMatches
}

/** `position` is the place that the team had on the screen of who asks. */
export function requireNewTeam(
  situation: NewTeamSituation,
  position: number
): void {
  const { session, teamCount, queuedPlayers } = situation
  if (session.status !== "in_progress") throw new InvalidTransitionError()
  if (!hasMatchToCome(situation)) throw new MatchLimitReachedError()
  if (position <= teamCount) throw new TeamAlreadyFormedError()
  if (teamCount >= session.config.maxTeams) throw new TeamLimitReachedError()
  if (position > teamCount + 1) throw new InvalidTransitionError()
  if (queuedPlayers < session.config.fieldPlayersPerTeam) {
    throw new QueueTooShortError()
  }
}
