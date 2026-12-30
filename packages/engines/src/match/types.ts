/** Instants in milliseconds since the epoch, all by the clock of the server. */
export interface ClockPause {
  readonly clientEventId: string
  readonly pausedAt: number
  /** Null while the match is paused. */
  readonly resumedAt: number | null
}

export interface MatchClock {
  readonly startedAt: number
  /** Null while the match is played. */
  readonly endedAt: number | null
  readonly pauses: readonly ClockPause[]
}

export interface ReceivedPause extends ClockPause {
  /** When the server learned that the match went on, later than `resumedAt` on a slow network. */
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
