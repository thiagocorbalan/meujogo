import { withClock, type MatchClock } from "@meujogo/engines"
import { toPause } from "./match-clock.js"
import type {
  EventMinute,
  MatchEventWriter,
  StoredEvent,
} from "./ports/match-event-store.js"
import type {
  MatchRef,
  MatchWriter,
  Participation,
  StaySeconds,
} from "./ports/match-store.js"

export interface ClockUpdate {
  /** The match as it is recorded. */
  readonly recorded: {
    readonly stays: readonly Participation[]
    readonly events: readonly StoredEvent[]
    readonly clock: MatchClock
  }
  readonly clock: MatchClock
  /** When the server learned of it. */
  readonly now: number
}

/** Saves the pauses that changed and the seconds that the end of one takes back. */
export class ClockWriter {
  constructor(
    private readonly matches: Pick<MatchWriter, "savePause" | "correctStays">,
    private readonly events: Pick<MatchEventWriter, "correctMinutes">
  ) {}

  async save(
    ref: MatchRef,
    { recorded, clock, now }: ClockUpdate
  ): Promise<void> {
    const pauses = clock.pauses.filter(
      (pause) => !recorded.clock.pauses.includes(pause)
    )
    for (const pause of pauses) {
      await this.matches.savePause(ref, toPause(pause, now))
    }
    const corrected = withClock(recorded, clock)
    const stays = changedStays(recorded.stays, corrected.stays)
    if (stays.length > 0) await this.matches.correctStays(ref, stays)
    const minutes = changedMinutes(recorded.events, corrected.events)
    if (minutes.length > 0) await this.events.correctMinutes(ref, minutes)
  }
}

function changedStays(
  recorded: readonly Participation[],
  corrected: readonly Participation[]
): StaySeconds[] {
  const known = new Map(recorded.map((stay) => [stay.id, stay]))
  return corrected.flatMap(({ id, enteredAtS, leftAtS }) => {
    const before = known.get(id)
    const isSame =
      before?.enteredAtS === enteredAtS && before.leftAtS === leftAtS
    return isSame ? [] : [{ id, enteredAtS, leftAtS }]
  })
}

function changedMinutes(
  recorded: readonly StoredEvent[],
  corrected: readonly StoredEvent[]
): EventMinute[] {
  const known = new Map(
    recorded.map(({ clientEventId, minuteS }) => [clientEventId, minuteS])
  )
  return corrected.flatMap(({ clientEventId, minuteS }) =>
    minuteS === null || minuteS === known.get(clientEventId)
      ? []
      : [{ clientEventId, minuteS }]
  )
}
