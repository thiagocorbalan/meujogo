import { actualSecondOf, type SeenSecond } from "./actual-second.ts"
import { openPauseOf, withoutPause } from "./late-pause.ts"
import { peopleOf } from "./lineup.ts"
import { playedSeconds } from "./played-seconds.ts"
import { lastStayOf, lastToStart } from "./stays.ts"
import type { MatchClock, MatchState, MatchStay } from "./types.ts"

/**
 * When something happened, by the seconds as they are recorded. While a pause that arrived
 * late is open, everything after its start is shown in one second, and what is new can
 * be in any of them. It has to be in one where its people were together on the field: the
 * end of the pause keeps the order of the seconds, and so keeps them there.
 */
export interface Moment {
  readonly from: number
  readonly to: number
  /** The one to record, if everybody was there. */
  readonly wanted: number
  /**
   * What the device had seen of the changes that are, or were, shown in that second: all
   * of them, all that were not over in it, or nobody knows which.
   */
  readonly saw?: "all" | "later" | "unknown"
}

const exactly = (second: number): Moment => ({
  ...{ from: second, to: second, wanted: second },
})

/** `null` when the device cannot have seen that second. */
export function momentSeen(
  clock: MatchClock,
  seen: SeenSecond,
  now: number
): Moment | null {
  const open = openPauseOf(clock)
  const knewOpen = open && seen.seenPauses.includes(open.clientEventId)
  const recordedClock = open && !knewOpen ? withoutPause(clock, open) : clock
  const second = actualSecondOf(recordedClock, seen, now)
  if (second === null) return null
  if (open && knewOpen && second === playedSeconds(clock, open.pausedAt)) {
    return { ...exactly(second), to: Infinity, saw: "all" }
  }
  return afterPauses(recordedClock, seen.seenPauses, second)
}

/**
 * The second to record for a change: the first one, since it was marked, that comes after
 * what is recorded of its people. Only an open pause can have something later than it.
 */
export function secondOfChange(
  { stays, events }: Pick<MatchState, "stays" | "events">,
  { wanted, saw }: Moment,
  playerIds: readonly string[]
): number {
  if (saw !== "all") return wanted
  const recorded = [
    ...stays
      .filter(({ playerId }) => playerIds.includes(playerId))
      .flatMap(({ enteredAtS, leftAtS }) => [enteredAtS, leftAtS]),
    ...events
      .filter((event) => !event.isVoided)
      .filter((event) => peopleOf(event).some((id) => playerIds.includes(id)))
      .map(({ minuteS }) => minuteS),
  ]
  return Math.max(wanted, ...recorded.filter((known) => known !== null))
}

/** For a minute that somebody reads in the match, as the one of an event. */
export function momentAt(clock: MatchClock, minuteS: number): Moment {
  const open = openPauseOf(clock)
  const stoppedAtS = open && playedSeconds(clock, open.pausedAt)
  return stoppedAtS !== undefined && minuteS >= stoppedAtS
    ? { from: stoppedAtS, to: Infinity, wanted: minuteS, saw: "all" }
    : exactly(minuteS)
}

/** Where a pause stopped the time, its end may have moved who the device had on the field. */
function afterPauses(
  clock: MatchClock,
  seenPauses: readonly string[],
  second: number
): Moment {
  const ended = clock.pauses.filter(
    ({ pausedAt, resumedAt }) =>
      resumedAt !== null && playedSeconds(clock, pausedAt) === second
  )
  if (ended.length === 0) return exactly(second)
  if (ended.some(({ clientEventId }) => !seenPauses.includes(clientEventId))) {
    return { ...exactly(second), saw: "unknown" }
  }
  // An entry later than the end was received is not of what the device had seen.
  const movedUntil = ended.map(({ resumeReceivedAt }) =>
    resumeReceivedAt == null ? Infinity : playedSeconds(clock, resumeReceivedAt)
  )
  return { ...exactly(second), to: Math.max(...movedUntil), saw: "later" }
}

/**
 * All of one team, the last one that the player had. None when the team is in doubt, and
 * the last one in the match when nobody knows the moment.
 */
export function staysIn(
  stays: readonly MatchStay[],
  playerId: string,
  moment: Moment | null
): readonly MatchStay[] {
  if (!moment) {
    const last = lastStayOf(stays, playerId)
    return last ? [last] : []
  }
  const { from, to, saw } = moment
  const there = stays.filter(
    (stay) =>
      stay.playerId === playerId &&
      stay.enteredAtS <= to &&
      (stay.leftAtS === null || stay.leftAtS >= from)
  )
  const teamId = lastToStart(there)?.teamId
  const later = there.filter(
    ({ leftAtS }) => leftAtS === null || leftAtS > from
  )
  const possible =
    saw === "unknown" ? there : saw === "later" && later.length > 0 ? later : []
  return possible.some((stay) => stay.teamId !== teamId)
    ? []
    : there.filter((stay) => stay.teamId === teamId)
}

/** The nearest second to the wanted one with both on the field. */
export function secondTogether(
  { from, to, wanted }: Moment,
  stays: readonly MatchStay[],
  others: readonly MatchStay[] = stays
): number | null {
  const seconds = stays.flatMap((stay) =>
    others.flatMap((other) => {
      const start = Math.max(from, stay.enteredAtS, other.enteredAtS)
      const end = Math.min(to, stay.leftAtS ?? to, other.leftAtS ?? to)
      return start <= end ? [Math.min(Math.max(wanted, start), end)] : []
    })
  )
  const distance = (second: number) => Math.abs(second - wanted)
  return seconds.toSorted((a, b) => distance(a) - distance(b))[0] ?? null
}
