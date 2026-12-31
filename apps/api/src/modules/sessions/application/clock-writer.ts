import type { MatchState } from "@meujogo/engines"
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

export interface ClockChange {
  readonly before: Pick<MatchState, "clock"> & {
    readonly stays: readonly Participation[]
    readonly events: readonly StoredEvent[]
  }
  /** What the engine made of it: the same stays and events, in the same order. */
  readonly after: Pick<MatchState, "clock" | "stays" | "events">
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
    { before, after, now }: ClockChange
  ): Promise<void> {
    const pauses = after.clock.pauses.filter(
      (pause) => !before.clock.pauses.includes(pause)
    )
    for (const pause of pauses) {
      await this.matches.savePause(ref, toPause(pause, now))
    }
    const stays = correctedStays(before.stays, after.stays)
    if (stays.length > 0) await this.matches.correctStays(ref, stays)
    const minutes = correctedMinutes(before.events, after.events)
    if (minutes.length > 0) await this.events.correctMinutes(ref, minutes)
  }
}

function correctedStays(
  before: ClockChange["before"]["stays"],
  after: MatchState["stays"]
): StaySeconds[] {
  return before.flatMap(({ id, enteredAtS, leftAtS }, index) => {
    const stay = after[index]
    if (!stay) throw new Error("The clock took somebody off the match")
    const isSame = stay.enteredAtS === enteredAtS && stay.leftAtS === leftAtS
    return isSame
      ? []
      : [{ id, enteredAtS: stay.enteredAtS, leftAtS: stay.leftAtS }]
  })
}

function correctedMinutes(
  before: ClockChange["before"]["events"],
  after: MatchState["events"]
): EventMinute[] {
  const minutes = new Map(
    before.map(({ clientEventId, minuteS }) => [clientEventId, minuteS])
  )
  return after.flatMap(({ clientEventId, minuteS }) =>
    minuteS === null || minuteS === minutes.get(clientEventId)
      ? []
      : [{ clientEventId, minuteS }]
  )
}
