import type { Period } from "../../domain/game-day.js"
import type { ScheduledSession } from "../../domain/scheduling.js"
import type {
  Session,
  SessionConfig,
  SessionVenue,
} from "../../domain/session.js"

export const SESSION_SCHEDULER = Symbol("SessionScheduler")

export interface SchedulableVenue extends SessionVenue {
  readonly isArchived: boolean
}

export interface NewSession extends Pick<
  Session,
  "startsAt" | "status" | "matchFormat" | "plannedMatches" | "config"
> {
  readonly venueId: string
}

export interface SessionScheduler {
  /** One new session at a time in each group, until the transaction ends. */
  lockConfig(groupId: string): Promise<SessionConfig>
  hasInProgress(groupId: string): Promise<boolean>
  listBetween(groupId: string, period: Period): Promise<ScheduledSession[]>
  /** `null` means that the group has no such venue. */
  findVenue(groupId: string, venueId: string): Promise<SchedulableVenue | null>
  /**
   * Saves it in the open season of the group, and answers its id.
   * Throws `SessionAlreadyExistsError` when another one starts at the same time.
   */
  create(groupId: string, session: NewSession): Promise<string>
}
