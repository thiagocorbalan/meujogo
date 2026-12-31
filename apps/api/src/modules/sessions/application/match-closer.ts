import { endClock, playedSeconds, type ReceivedClock } from "@meujogo/engines"
import { toPause } from "./match-clock.js"
import type { MatchGoalkeepers } from "./match-goalkeepers.js"
import type { Roster } from "./ports/attendance-roster.js"
import type { MatchRef, MatchWriter } from "./ports/match-store.js"

export interface MatchToClose {
  readonly clock: ReceivedClock
  readonly endedAt: number
  readonly roster: Roster
}

/** What a match that is over leaves behind. While the tiebreak is awaited, it may still go on. */
export class MatchCloser {
  constructor(
    private readonly writer: MatchWriter,
    private readonly goalkeepers: MatchGoalkeepers
  ) {}

  async close(
    ref: MatchRef,
    { clock, endedAt, roster }: MatchToClose
  ): Promise<void> {
    await this.closePause(ref, clock, endedAt)
    await this.writer.closeParticipations(ref, playedSeconds(clock, endedAt))
    await this.goalkeepers.releaseImprovised(ref, roster)
  }

  private async closePause(
    ref: MatchRef,
    clock: ReceivedClock,
    endedAt: number
  ): Promise<void> {
    const closed = endClock(clock, endedAt).pauses.find(
      (_, index) => clock.pauses[index]?.resumedAt === null
    )
    if (closed) await this.writer.savePause(ref, toPause(closed, endedAt))
  }
}
