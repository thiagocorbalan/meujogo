import type {
  Match,
  MatchPause,
  MatchSummary,
  MatchTeams,
} from "../../domain/match.js"
import type { SessionRef } from "../session-ref.js"

export const MATCH_READER = Symbol("MatchReader")

export interface MatchRef extends SessionRef {
  readonly matchId: string
}

export interface Participant {
  readonly playerId: string
  readonly teamId: string
  readonly role: "outfield" | "goalkeeper"
}

export interface Participation extends Participant {
  readonly id: string
  /** In seconds of played time, as when the player left. */
  readonly enteredAtS: number
  /** `null` while on the field. */
  readonly leftAtS: number | null
}

export interface MatchReader {
  /** In the order of the session. */
  listMatches(ref: SessionRef): Promise<MatchSummary[]>
  /** `null` means that the session of the group has no such match. */
  findMatch(ref: MatchRef): Promise<Match | null>
  listParticipations(ref: MatchRef): Promise<Participation[]>
}

export interface NewMatch extends MatchTeams {
  readonly number: number
  readonly startedAt: Date
  readonly participants: readonly Participant[]
}

export interface ParticipationChanges {
  readonly removedIds: readonly string[]
  /** Who left the field, or came back when `leftAtS` is `null`. */
  readonly changed: readonly Pick<Participation, "id" | "leftAtS">[]
  readonly entered: readonly (Participant & Pick<Participation, "enteredAtS">)[]
}

/** `leftAtS` is `null` while on the field. */
export type StaySeconds = Pick<Participation, "id" | "enteredAtS" | "leftAtS">

export interface MatchEnd {
  readonly status: "awaiting_tiebreak" | "finished"
  readonly endedAt: Date
  /** The account of who asked. */
  readonly endedBy: string
}

export const MATCH_WRITER = Symbol("MatchWriter")

/** Every write needs the lock of the session. */
export interface MatchWriter {
  /** Throws `SessionInProgressError` when the group has another one in progress. */
  startSession(ref: SessionRef): Promise<void>
  /** Answers its id. Throws `MatchInProgressError` when another one came first. */
  startMatch(ref: SessionRef, match: NewMatch): Promise<string>
  /** Takes the place of the one with the same `clientEventId`. */
  savePause(ref: MatchRef, pause: MatchPause): Promise<void>
  endMatch(ref: MatchRef, end: MatchEnd): Promise<void>
  /** Of one that ended: when and by whom stays as it was. `null` when nobody had to be chosen. */
  settleMatch(ref: MatchRef, advancingTeamId: string | null): Promise<void>
  /** Of one that ended: when and by whom stays as it was, and who was chosen is forgotten. */
  askTiebreak(ref: MatchRef): Promise<void>
  /** As if nobody had ended it. */
  reopenMatch(ref: MatchRef): Promise<void>
  saveParticipations(
    ref: MatchRef,
    changes: ParticipationChanges
  ): Promise<void>
  /** By the clock: nobody enters or leaves the field with it. */
  correctStays(ref: MatchRef, stays: readonly StaySeconds[]): Promise<void>
  /** Of who is still on the field. Whoever entered after `leftAtS` leaves at once. */
  closeParticipations(ref: MatchRef, leftAtS: number): Promise<void>
}
