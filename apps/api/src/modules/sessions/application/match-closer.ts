import { endClock, playedSeconds, type ReceivedClock } from "@meujogo/engines"
import type { Match } from "../domain/match.js"
import { toClock, toPause } from "./match-clock.js"
import type { EndedMatch, MatchGoalkeepers } from "./match-goalkeepers.js"
import type { Roster } from "./ports/attendance-roster.js"
import type { MatchReader, MatchRef, MatchWriter } from "./ports/match-store.js"

export interface MatchToClose {
  readonly session: { readonly config: EndedMatch["config"] }
  readonly match: Match
  readonly endedAt: number
  readonly roster: Roster
}

/** What a match that is over leaves behind. While the tiebreak is awaited, it may still go on. */
export class MatchCloser {
  constructor(
    private readonly reader: Pick<MatchReader, "listParticipations">,
    private readonly writer: MatchWriter,
    private readonly goalkeepers: MatchGoalkeepers
  ) {}

  async close(
    ref: MatchRef,
    { session, match, endedAt, roster }: MatchToClose
  ): Promise<void> {
    const clock = toClock(match)
    const present = (await this.reader.listParticipations(ref)).filter(
      ({ leftAtS }) => leftAtS === null
    )
    await this.closePause(ref, clock, endedAt)
    await this.writer.closeParticipations(ref, playedSeconds(clock, endedAt))
    const { teamAId, teamBId } = match
    await this.goalkeepers.keepAfter(ref, {
      teams: { teamAId, teamBId },
      ...{ config: session.config, roster, present },
    })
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
