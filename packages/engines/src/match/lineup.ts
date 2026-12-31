import { lastStayOf } from "./stays.ts"
import type {
  LineupEvent,
  MatchClock,
  MatchEvent,
  MatchState,
  MatchStay,
} from "./types.ts"

export function isLineupEvent(event: MatchEvent): event is LineupEvent {
  return (
    event.type === "substitution" ||
    event.type === "injury" ||
    event.type === "goalkeeper_change"
  )
}

export function openStayOf(
  stays: readonly MatchStay[],
  playerId: string
): MatchStay | undefined {
  return stays.find(
    (stay) => stay.playerId === playerId && stay.leftAtS === null
  )
}

export function leaveField(
  stays: readonly MatchStay[],
  playerId: string,
  second: number
): MatchStay[] {
  const open = openStayOf(stays, playerId)
  return stays.map((stay) =>
    // A pause that arrives late may leave the second before the one of the entry.
    stay === open
      ? { ...stay, leftAtS: Math.max(stay.enteredAtS, second) }
      : stay
  )
}

export function enterField(
  stays: readonly MatchStay[],
  {
    second,
    ...entering
  }: Pick<MatchStay, "playerId" | "teamId" | "role"> & {
    readonly second: number
  }
): MatchStay[] {
  const lastLeftAtS = lastStayOf(stays, entering.playerId)?.leftAtS ?? 0
  const enteredAtS = Math.max(second, lastLeftAtS)
  return [...stays, { ...entering, enteredAtS, leftAtS: null }]
}

/** Who is on the field or, in a match that ended, was there at the end. */
export function onField<Stay extends MatchStay>({
  stays,
  events,
  clock,
}: {
  readonly stays: readonly Stay[]
  readonly events: readonly MatchEvent[]
  readonly clock: Pick<MatchClock, "endedAt">
}): Stay[] {
  if (clock.endedAt === null) {
    return stays.filter(({ leftAtS }) => leftAtS === null)
  }
  // A change in the last second leaves at the same time as the end.
  return stays.filter(
    (stay) =>
      lastStayOf(stays, stay.playerId) === stay &&
      !wasTakenOff(events, stay.playerId)
  )
}

/** The stays from before the event. `null` when something that came later depends on it. */
export function staysWithout(
  { stays, events }: Pick<MatchState, "stays" | "events">,
  event: LineupEvent
): MatchStay[] | null {
  const index = events.indexOf(event)
  const later = events.slice(index + 1).filter(({ isVoided }) => !isVoided)
  const entered = enteredIn(event)
  const left = leftIn(event)
  const isNeeded = later.some((other) => {
    const people = peopleOf(other)
    const moved = isLineupEvent(other) ? [...entered, ...left] : entered
    return moved.some((playerId) => people.includes(playerId))
  })
  if (isNeeded) return null

  const restored = staysBefore(stays, event, events.slice(0, index))
  return hasSecondGoalkeeper(restored) ? null : restored
}

/** As they were when that event was recorded, in a match that is played. */
export function staysUntil(
  { stays, events }: Pick<MatchState, "stays" | "events">,
  event: MatchEvent
): readonly MatchStay[] {
  return rewind(stays, events, events.indexOf(event))
}

/** Of who started the match, in a match that is played. */
export function staysAtStart({
  stays,
  events,
}: Pick<MatchState, "stays" | "events">): readonly MatchStay[] {
  return rewind(stays, events, 0)
}

function rewind(
  stays: readonly MatchStay[],
  events: readonly MatchEvent[],
  start: number
): readonly MatchStay[] {
  return events.reduceRight(
    (current, event, index) =>
      index < start ||
      !isLineupEvent(event) ||
      event.isVoided ||
      isForNextMatch(event)
        ? current
        : staysBefore(current, event, events.slice(0, index)),
    stays
  )
}

/** Without what the event did, when nothing that came later depends on it. */
function staysBefore(
  stays: readonly MatchStay[],
  event: LineupEvent,
  before: readonly MatchEvent[]
): MatchStay[] {
  const [entered, left] = [enteredIn(event), leftIn(event)]
  const opened = entered.map((playerId) => openStayOf(stays, playerId))
  const remaining = stays.filter((stay) => !opened.includes(stay))
  const reopened = new Set(
    [...entered, ...left]
      .filter((playerId) => !wasTakenOff(before, playerId))
      .map((playerId) => lastStayOf(remaining, playerId))
  )
  return remaining.map((stay) =>
    reopened.has(stay) ? { ...stay, leftAtS: null } : stay
  )
}

function hasSecondGoalkeeper(stays: readonly MatchStay[]): boolean {
  const defended = stays
    .filter(({ role, leftAtS }) => role === "goalkeeper" && leftAtS === null)
    .map(({ teamId }) => teamId)
  return new Set(defended).size < defended.length
}

/** By the last change that had to do with the player. */
function wasTakenOff(events: readonly MatchEvent[], playerId: string): boolean {
  const last = events
    .filter(isLineupEvent)
    .filter((event) => !event.isVoided && !isForNextMatch(event))
    .findLast((event) => peopleOf(event).includes(playerId))
  return last !== undefined && !enteredIn(last).includes(playerId)
}

function isForNextMatch(event: LineupEvent): boolean {
  return event.type === "goalkeeper_change" && event.isBetweenMatches
}

/** Who has a new stay since the event. */
function enteredIn(event: LineupEvent): string[] {
  return event.type === "goalkeeper_change"
    ? known([event.playerId, event.replacementPlayerId])
    : known([event.relatedPlayerId])
}

function leftIn(event: LineupEvent): string[] {
  const entered = enteredIn(event)
  return peopleOf(event).filter((playerId) => !entered.includes(playerId))
}

function peopleOf(event: MatchEvent): string[] {
  const { playerId, relatedPlayerId } = event
  return known([
    playerId,
    relatedPlayerId,
    event.type === "goalkeeper_change" ? event.replacementPlayerId : null,
  ])
}

function known(playerIds: readonly (string | null)[]): string[] {
  return playerIds.filter((playerId) => playerId !== null)
}
