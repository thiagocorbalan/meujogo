import { pausesOf, playedSeconds } from "./played-seconds.ts"
import { onField } from "./lineup.ts"
import type { MatchClock, MatchState, MatchStay } from "./types.ts"

/**
 * Where to look for who was on the field in that minute. A pause that arrives late
 * takes back played time, and the event may be beyond what is left.
 */
export function secondOnField(
  minuteS: number | null,
  clock: MatchClock,
  now: number
): number | null {
  return minuteS === null ? null : Math.min(minuteS, playedSeconds(clock, now))
}

/**
 * With the entries that such a pause left beyond the played time back to its start,
 * so that who is on the field already is there.
 */
export function staysOnClock(
  stays: readonly MatchStay[],
  clock: MatchClock,
  now: number
): readonly MatchStay[] {
  const lost = secondsLost(clock, now)
  if (!lost) return stays
  return stays.map((stay) =>
    stay.enteredAtS > lost.playedS
      ? { ...stay, enteredAtS: lost.pausedAtS }
      : stay
  )
}

/**
 * The same for who had left, when the event is a new one: in the time that is left, they
 * were off the field since the pause started. An event from before the pause arrived is
 * looked up with the exits of then.
 */
export function withExitsOnClock(state: MatchState, now: number): MatchState {
  const { stays, clock } = state
  const lost = secondsLost(clock, now)
  if (!lost) return state
  const present = onField(state)
  return {
    ...state,
    stays: stays.map((stay) => {
      const { enteredAtS, leftAtS } = stay
      const isOver = leftAtS !== null && !present.includes(stay)
      if (!isOver || leftAtS <= lost.playedS) return stay
      const start = enteredAtS > lost.playedS ? 0 : enteredAtS
      return { ...stay, leftAtS: Math.max(start, lost.pausedAtS) }
    }),
  }
}

/** What the last pause may have taken back: from its start to the time played so far. */
function secondsLost(
  clock: MatchClock,
  now: number
): { readonly playedS: number; readonly pausedAtS: number } | null {
  const pausedAt = pausesOf(clock).at(-1)?.pausedAt
  if (pausedAt === undefined) return null
  return {
    playedS: playedSeconds(clock, now),
    pausedAtS: playedSeconds(clock, pausedAt),
  }
}
