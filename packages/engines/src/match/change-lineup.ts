import { actualSecondOf, type SeenSecond } from "./actual-second.ts"
import { secondToRecord } from "./late-pause.ts"
import { accepted, refused } from "./match-change.ts"
import type {
  LineupEvent,
  MatchChange,
  MatchRefusal,
  MatchState,
  MatchStay,
} from "./types.ts"
import { withNewEvent } from "./with-new-event.ts"

export interface NewLineupEvent extends SeenSecond {
  readonly clientEventId: string
}

export type LineupChange =
  | {
      readonly accepted: true
      readonly event: LineupEvent
      readonly stays: readonly MatchStay[]
    }
  | { readonly accepted: false; readonly refusal: MatchRefusal }

/** Already recorded, even if voided since then, the first one stays. */
export function changeLineup(
  state: MatchState,
  command: NewLineupEvent,
  now: number,
  changeAt: (second: number) => LineupChange
): MatchChange {
  const { events, clock } = state
  if (events.some((event) => event.clientEventId === command.clientEventId)) {
    return accepted(state)
  }
  if (clock.endedAt !== null) return refused("match_not_running")
  const second = actualSecondOf(clock, command, now)
  if (second === null) return refused("impossible_played_second")
  const change = changeAt(secondToRecord(state, second))
  if (!change.accepted) return change
  return withNewEvent({ ...state, stays: change.stays }, change)
}
