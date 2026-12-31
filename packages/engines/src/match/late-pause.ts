import type { NewEventResult } from "./new-event.ts"
import { instantOfPlayedSecond, playedSeconds } from "./played-seconds.ts"
import { lastStayOf } from "./stays.ts"
import type {
  ClockPause,
  MatchClock,
  MatchEvent,
  MatchState,
  MatchStay,
} from "./types.ts"

type RecordedMatch = Pick<MatchState, "stays" | "events" | "clock">

/** No recorded second is beyond the end, or was still to come when it was recorded. */
const AFTER_EVERYTHING = Number.MAX_SAFE_INTEGER

/**
 * The match with that clock. When a pause is over in it, what was recorded after the start
 * of the pause, by who did not know of it, goes to the second that was really played.
 * Before that the pause has no length, and the seconds have to stay as they were recorded.
 */
export function withClock<Match extends RecordedMatch>(
  match: Match,
  clock: MatchClock
): Match {
  const ended = openPauseOf(match.clock)
  if (!ended || openPauseOf(clock)) return { ...match, clock }

  const clockThen = {
    ...clock,
    pauses: clock.pauses.filter(
      ({ clientEventId }) => clientEventId !== ended.clientEventId
    ),
  }
  return {
    ...withSeconds(match, (recordedS) =>
      playedSeconds(
        clock,
        instantOfPlayedSecond(clockThen, recordedS, AFTER_EVERYTHING)
      )
    ),
    clock,
  }
}

/** Only to show it: no second beyond where an open pause stopped the time. */
export function withinPlayedTime<Match extends RecordedMatch>(
  match: Match
): Match {
  const { clock } = match
  const open = openPauseOf(clock)
  if (!open) return match
  const stoppedAtS = playedSeconds(clock, open.pausedAt)
  return withSeconds(match, (recordedS) => Math.min(recordedS, stoppedAtS))
}

/**
 * The second to record for something new. While a pause that arrived late is open, what was
 * recorded after its start still has the seconds of before. Something new comes after all
 * of it, or the end of the pause would put the two in the wrong order.
 */
export function secondToRecord(match: RecordedMatch, second: number): number {
  if (!isWhereItStopped(match.clock, second)) return second
  const recorded = [
    ...match.stays.flatMap(({ enteredAtS, leftAtS }) => [enteredAtS, leftAtS]),
    ...match.events.map(({ isVoided, minuteS }) => (isVoided ? null : minuteS)),
  ]
  return Math.max(second, ...recorded.filter((known) => known !== null))
}

/**
 * The event in the nearest second to `wanted` that has its people on the field as the stays
 * were recorded, which is not always where an open pause stopped the time.
 */
export function whileOnField(
  { stays, clock }: RecordedMatch,
  result: NewEventResult,
  wanted: number
): NewEventResult {
  if (!result.accepted) return result
  const { event } = result
  if (!isWhereItStopped(clock, event.minuteS)) return result
  const involved = [event.playerId, event.relatedPlayerId].flatMap(
    (id) => (id === null ? undefined : lastStayOf(stays, id)) ?? []
  )
  const minuteS = Math.max(
    ...involved.map(({ enteredAtS }) => enteredAtS),
    Math.min(wanted, ...involved.map(({ leftAtS }) => leftAtS ?? Infinity))
  )
  return { accepted: true, event: { ...event, minuteS } }
}

function isWhereItStopped(clock: MatchClock, second: number | null): boolean {
  const open = openPauseOf(clock)
  return open !== undefined && second === playedSeconds(clock, open.pausedAt)
}

function openPauseOf({ pauses }: MatchClock): ClockPause | undefined {
  return pauses.find(({ resumedAt }) => resumedAt === null)
}

function withSeconds<Match extends RecordedMatch>(
  match: Match,
  change: (second: number) => number
): Match {
  const changeKnown = (second: number | null) =>
    second === null ? null : change(second)
  return {
    ...match,
    events: match.events.map((event): MatchEvent => ({
      ...event,
      minuteS: changeKnown(event.minuteS),
    })),
    stays: match.stays.map((stay): MatchStay => ({
      ...stay,
      enteredAtS: change(stay.enteredAtS),
      leftAtS: changeKnown(stay.leftAtS),
    })),
  }
}
