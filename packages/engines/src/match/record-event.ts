import { actualSecondOf, type SeenSecond } from "./actual-second.ts"
import { secondToRecord, whileOnField } from "./late-pause.ts"
import { accepted, refused } from "./match-change.ts"
import {
  eventAt,
  type NewGoal,
  type NewMissedPenalty,
  type NewOwnGoal,
} from "./new-event.ts"
import { playedSeconds } from "./played-seconds.ts"
import { withExitsOnClock } from "./second-on-field.ts"
import { lastStayOf } from "./stays.ts"
import type { MatchChange, MatchClock, MatchState } from "./types.ts"
import { withNewEvent } from "./with-new-event.ts"

export interface RecordGoal extends NewGoal, SeenSecond {
  readonly assistPlayerId?: string | undefined
}

export interface RecordOwnGoal extends NewOwnGoal, SeenSecond {}

export interface RecordMissedPenalty extends NewMissedPenalty, SeenSecond {}

export type RecordEvent = RecordGoal | RecordOwnGoal | RecordMissedPenalty

/** Already recorded, even if voided since then, the first one stays. */
export function recordEvent(
  state: MatchState,
  command: RecordEvent,
  now: number
): MatchChange {
  const { events, clock } = state
  if (events.some((event) => event.clientEventId === command.clientEventId)) {
    return accepted(state)
  }
  if (clock.endedAt !== null) return refused("match_not_running")
  const minuteS = actualSecondOf(clock, command, now)
  if (minuteS === null) return refused("impossible_played_second")
  const field = withExitsOnClock(state, now)
  const result = eventAt(field, command, minuteS, now)
  if (!result.accepted && isStartOfPause(clock, command, minuteS)) {
    // To the device they were on the field, and the end of the pause moved the entry.
    const enteredAtS = lastEntryOf(state, command)
    if (enteredAtS > minuteS) {
      return withNewEvent(state, eventAt(field, command, enteredAtS, now))
    }
  }
  return withNewEvent(
    state,
    whileOnField(state, result, secondToRecord(state, minuteS))
  )
}

function isStartOfPause(
  clock: MatchClock,
  { seenPauses }: SeenSecond,
  second: number
): boolean {
  return clock.pauses.some(
    ({ clientEventId, pausedAt }) =>
      seenPauses.includes(clientEventId) &&
      playedSeconds(clock, pausedAt) === second
  )
}

/** Of who did it and who assisted. */
function lastEntryOf({ stays }: MatchState, command: RecordEvent): number {
  const { playerId } = command
  const assistPlayerId =
    command.type === "goal" ? command.assistPlayerId : undefined
  return Math.max(
    ...[playerId, assistPlayerId].map(
      (id) => (id && lastStayOf(stays, id)?.enteredAtS) || 0
    )
  )
}
