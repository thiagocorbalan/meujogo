import type { SeenSecond } from "./actual-second.ts"
import { accepted, refused } from "./match-change.ts"
import { momentSeen, secondOfChange } from "./moment.ts"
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
  readonly outPlayerId?: string | undefined
  readonly inPlayerId?: string | undefined
  readonly replacementPlayerId?: string | undefined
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
  const moment = momentSeen(clock, command, now)
  if (!moment) return refused("impossible_played_second")
  const { outPlayerId, inPlayerId, replacementPlayerId } = command
  const people = [outPlayerId, inPlayerId, replacementPlayerId].filter(
    (playerId) => playerId !== undefined
  )
  const change = changeAt(secondOfChange(state, moment, people))
  if (!change.accepted) return change
  return withNewEvent({ ...state, stays: change.stays }, change)
}
