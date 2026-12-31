import {
  endClock,
  playedSeconds,
  withClock,
  type MatchEvent,
  type ReceivedClock,
} from "@meujogo/engines"
import type { Match } from "../domain/match.js"
import type { ClockWriter } from "./clock-writer.js"
import { toClock } from "./match-clock.js"
import type { EndedMatch, MatchGoalkeepers } from "./match-goalkeepers.js"
import type { Roster } from "./ports/attendance-roster.js"
import type { MatchEventReader } from "./ports/match-event-store.js"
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
    private readonly reader: Pick<
      MatchReader,
      "listParticipations" | "listMatches"
    >,
    private readonly writer: Pick<MatchWriter, "closeParticipations">,
    private readonly goalkeepers: Pick<MatchGoalkeepers, "keepAfter">,
    private readonly events: Pick<MatchEventReader, "listEvents">,
    private readonly clocks: Pick<ClockWriter, "save">
  ) {}

  async close(
    ref: MatchRef,
    { session, match, endedAt, roster }: MatchToClose
  ): Promise<void> {
    const clock = toClock(match)
    await this.endPause(ref, clock, endedAt)
    const participations = await this.reader.listParticipations(ref)
    await this.writer.closeParticipations(ref, playedSeconds(clock, endedAt))
    const { teamAId, teamBId } = match
    await this.goalkeepers.keepAfter(ref, {
      teams: { teamAId, teamBId },
      ...{ config: session.config, roster, participations },
      eventsBefore:
        session.config.goalkeeperMode === "none"
          ? []
          : await this.listEventsBefore(ref, match),
    })
  }

  private async listEventsBefore(
    ref: MatchRef,
    match: Match
  ): Promise<MatchEvent[]> {
    const matches = await this.reader.listMatches(ref)
    const before = matches.findLast(({ number }) => number < match.number)
    return before ? this.events.listEvents({ ...ref, matchId: before.id }) : []
  }

  private async endPause(
    ref: MatchRef,
    clock: ReceivedClock,
    endedAt: number
  ): Promise<void> {
    if (clock.pauses.every(({ resumedAt }) => resumedAt !== null)) return
    const before = {
      clock,
      stays: await this.reader.listParticipations(ref),
      events: await this.events.listEvents(ref),
    }
    const after = withClock(before, endClock(clock, endedAt))
    await this.clocks.save(ref, { before, after, now: endedAt })
  }
}
