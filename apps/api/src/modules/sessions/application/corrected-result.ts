import { scoreOf, type MatchEvent } from "@meujogo/engines"
import { advancingAfterCorrection } from "../domain/match-correction.js"
import { statusAfterEnd, type Match, type Score } from "../domain/match.js"
import type { LockedMatch } from "./locked-match-loader.js"
import { toClock } from "./match-clock.js"
import type { MatchCloser } from "./match-closer.js"
import type { Roster, RosterReader } from "./ports/attendance-roster.js"
import type { MatchReader, MatchRef, MatchWriter } from "./ports/match-store.js"

/** What the new score changes in a match that already ended. The teams and the next matches stay as they are. */
export class CorrectedResult {
  constructor(
    private readonly rosters: RosterReader,
    private readonly matches: MatchReader,
    private readonly writer: MatchWriter,
    private readonly closer: MatchCloser
  ) {}

  async settle(
    ref: MatchRef,
    { match, state }: Pick<LockedMatch, "match" | "state">,
    corrected: readonly MatchEvent[]
  ): Promise<void> {
    if (match.endedAt === null) return
    const roster = await this.rosters.read(ref)
    const after = scoreOf(corrected, match)
    if (match.status === "finished") {
      const before = scoreOf(state.events, match)
      return this.keepWhoStays(ref, match, roster, { before, after })
    }
    const status = statusAfterEnd(match.number, roster.teams.length, after)
    if (status === "finished") {
      const endedAt = match.endedAt.getTime()
      await this.closer.close(ref, { clock: toClock(match), endedAt, roster })
    }
  }

  private async keepWhoStays(
    ref: MatchRef,
    match: Match,
    { teams }: Roster,
    scores: { readonly before: Score; readonly after: Score }
  ): Promise<void> {
    const matches = await this.matches.listMatches(ref)
    const advancingTeamId = advancingAfterCorrection({
      match,
      isLast: matches.every(({ number }) => number <= match.number),
      teamCount: teams.length,
      ...scores,
    })
    if (advancingTeamId) {
      await this.writer.saveAdvancingTeam(ref, advancingTeamId)
    }
  }
}
