import { pausesOf, playedSeconds } from "./played-seconds.ts"
import { onField } from "./lineup.ts"
import { stayAt } from "./stays.ts"
import type { MatchClock, MatchState, MatchStay } from "./types.ts"

type Field = Pick<MatchState, "stays" | "clock">

/**
 * Where the player was in that minute, or in the match when it is not known. For a new
 * event, `field` comes from `withExitsOnClock`.
 */
export function stayOnClock(
  field: Field,
  playerId: string,
  minuteS: number | null,
  now: number
): MatchStay | undefined {
  const { stays, second } = fieldAt(field, minuteS, now)
  return stayAt(stays, playerId, second)
}

/**
 * Where to look for who was on the field in that minute. A pause that arrives late takes
 * back played time: an event beyond what is left is looked up at its end, and an entry
 * beyond it goes back to the start of the pause, so that who is on the field already is
 * there.
 */
export function fieldAt(
  { stays, clock }: Field,
  minuteS: number | null,
  now: number
): { readonly stays: readonly MatchStay[]; readonly second: number | null } {
  const playedS = playedSeconds(clock, now)
  const second = minuteS === null ? null : Math.min(minuteS, playedS)
  const lost = secondsLost(clock, now)
  if (!lost) return { stays, second }
  return {
    second,
    stays: stays.map((stay) =>
      stay.enteredAtS > lost.playedS
        ? { ...stay, enteredAtS: lost.pausedAtS }
        : stay
    ),
  }
}

/**
 * The same for who had left, when the event is a new one: in the time that is left, they
 * were off the field since the pause started. An event from before the pause arrived is
 * looked up with the exits of then.
 */
export function withExitsOnClock<
  State extends Pick<MatchState, "stays" | "events" | "clock">,
>(state: State, now: number): State {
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
