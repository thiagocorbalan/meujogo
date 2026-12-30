import { playedSeconds, type ReceivedClock } from "@meujogo/engines"
import { toPause } from "./match-clock.js"
import type { MatchGoalkeepers } from "./match-goalkeepers.js"
import type { Roster } from "./ports/attendance-roster.js"
import type { MatchRef, MatchWriter } from "./ports/match-store.js"

export interface MatchToClose {
  readonly clock: ReceivedClock
  readonly endedAt: number
  readonly roster: Roster
}

/** Leaves the match finished, with no open pause, nobody on the field and no improvised goalkeeper. */
export class MatchCloser {
  constructor(
    private readonly writer: MatchWriter,
    private readonly goalkeepers: MatchGoalkeepers
  ) {}

  async close(
    ref: MatchRef,
    { clock, endedAt, roster }: MatchToClose
  ): Promise<void> {
    await this.writer.endMatch(ref, {
      status: "finished",
      endedAt: new Date(endedAt),
    })
    await this.closePause(ref, clock, endedAt)
    await this.writer.closeParticipations(ref, playedSeconds(clock, endedAt))
    await this.goalkeepers.releaseImprovised(ref, roster)
  }

  private async closePause(
    ref: MatchRef,
    { pauses }: ReceivedClock,
    resumedAt: number
  ): Promise<void> {
    const open = pauses.find((pause) => pause.resumedAt === null)
    if (!open) return
    await this.writer.savePause(ref, toPause({ ...open, resumedAt }, resumedAt))
  }
}
