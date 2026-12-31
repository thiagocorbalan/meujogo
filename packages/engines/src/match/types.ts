import type { MatchRole } from "../elo/types.ts"
import type { FieldTeams } from "../field-teams.ts"
import type { GoalkeeperSlot } from "../goalkeepers/types.ts"

/** Instants in milliseconds since the epoch, all by the clock of the server. */
export interface ClockPause {
  readonly clientEventId: string
  readonly pausedAt: number
  /** Null while the match is paused. */
  readonly resumedAt: number | null
  /** When the server learned that the match went on. Without it, nobody knows. */
  readonly resumeReceivedAt?: number | null
}

export interface MatchClock {
  readonly startedAt: number
  /** Null while the match is played. */
  readonly endedAt: number | null
  readonly pauses: readonly ClockPause[]
}

export interface ReceivedPause extends ClockPause {
  /** Later than `resumedAt` on a slow network. */
  readonly resumeReceivedAt: number | null
}

export interface ReceivedClock extends MatchClock {
  readonly pauses: readonly ReceivedPause[]
}

export type ClockRefusal =
  | "match_ended"
  | "impossible_played_second"
  | "impossible_pause_length"
  | "unknown_pause"

export type ClockChange =
  | {
      readonly accepted: true
      /** The very clock that was received when there is nothing to change. */
      readonly clock: MatchClock
    }
  | { readonly accepted: false; readonly refusal: ClockRefusal }

/** One stay on the field: who left and came back has two in the match. */
export interface MatchStay {
  readonly playerId: string
  /** Of a goalkeeper, the team that is on their side in this match. */
  readonly teamId: string
  readonly role: MatchRole
  /** In seconds of played time, as when the player left. */
  readonly enteredAtS: number
  /** Null while on the field. */
  readonly leftAtS: number | null
}

interface RecordedEvent {
  readonly clientEventId: string
  /** In seconds of played time. Null when nobody knows it. */
  readonly minuteS: number | null
  /** Of who did it, also in an own goal. */
  readonly teamId: string
  readonly playerId: string
  readonly isVoided: boolean
}

export interface GoalEvent extends RecordedEvent {
  readonly type: "goal"
  readonly isPenalty: boolean
  /** Who assisted. */
  readonly relatedPlayerId: string | null
}

export interface OwnGoalEvent extends RecordedEvent {
  readonly type: "own_goal"
  readonly relatedPlayerId: null
}

export interface MissedPenaltyEvent extends RecordedEvent {
  readonly type: "missed_penalty"
  readonly result: "saved" | "off_target"
  /** The goalkeeper who saved it, when there was one. */
  readonly relatedPlayerId: string | null
}

export interface SubstitutionEvent extends RecordedEvent {
  readonly type: "substitution"
  /** Who came in for `playerId`. */
  readonly relatedPlayerId: string
  readonly reason: "fatigue" | "rotation" | "none"
  /** Only for this match: the teams of the session stay the same. */
  readonly isTemporary: boolean
}

export interface InjuryEvent extends RecordedEvent {
  readonly type: "injury"
  /** Who came in for `playerId`, when there was somebody. */
  readonly relatedPlayerId: string | null
}

export interface GoalkeeperChangeEvent extends RecordedEvent {
  readonly type: "goalkeeper_change"
  readonly slot: GoalkeeperSlot
  /** Who left the goal to `playerId`, when it was not empty. */
  readonly relatedPlayerId: string | null
  /** Who took the place of `playerId` in the line. */
  readonly replacementPlayerId: string | null
  /** For the match that comes next: nobody moved in this one. */
  readonly isBetweenMatches: boolean
}

/** An event that changes who is on the field. */
export type LineupEvent =
  SubstitutionEvent | InjuryEvent | GoalkeeperChangeEvent

export type MatchEvent =
  GoalEvent | OwnGoalEvent | MissedPenaltyEvent | LineupEvent

export interface MatchState {
  readonly teams: FieldTeams
  readonly stays: readonly MatchStay[]
  /** In the order they were recorded, with the voided ones. */
  readonly events: readonly MatchEvent[]
  readonly clock: MatchClock
  readonly assistsEnabled: boolean
  /** In the line, without the goalkeeper. Null while the device does not know it. */
  readonly playersPerTeam: number | null
  /** The `clientEventId` of the last event of who is asking, while that person can undo it. */
  readonly undoableEventId: string | null
}

export type MatchRefusal =
  | Exclude<ClockRefusal, "match_ended">
  | "match_not_running"
  | "player_not_on_field"
  | "assist_not_allowed"
  | "assist_already_set"
  | "unknown_event"
  | "not_last_event"
  | "place_taken"
  | "event_id_taken"
  | "impossible_minute"
  | "player_not_available"
  | "second_goalkeeper"
  | "guest_only_for_the_match"
  | "returns_only_for_the_match"
  | "unknown_slot"
  | "event_not_correctable"

export type MatchChange =
  | {
      readonly accepted: true
      /** The very state that was received when there is nothing to change. */
      readonly state: MatchState
    }
  | { readonly accepted: false; readonly refusal: MatchRefusal }

/** `a` is team A. */
export interface Score {
  readonly a: number
  readonly b: number
}
