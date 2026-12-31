import { instantOfPlayedSecond, playedSeconds } from "./played-seconds.ts"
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

  const clockThen = withoutPause(clock, ended)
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

export function openPauseOf({ pauses }: MatchClock): ClockPause | undefined {
  return pauses.find(({ resumedAt }) => resumedAt === null)
}

export function withoutPause(
  clock: MatchClock,
  { clientEventId }: Pick<ClockPause, "clientEventId">
): MatchClock {
  return {
    ...clock,
    pauses: clock.pauses.filter(
      (pause) => pause.clientEventId !== clientEventId
    ),
  }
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
