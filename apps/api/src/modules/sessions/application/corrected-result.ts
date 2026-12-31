import { scoreOf, type MatchEvent } from "@meujogo/engines"
import { choiceAfterCorrection } from "../domain/match-correction.js"
import {
  canReopen,
  statusAfterEnd,
  winnerOf,
  type Match,
  type Score,
} from "../domain/match.js"
import type { LockedMatch } from "./locked-match-loader.js"
import type { MatchCloser, MatchToClose } from "./match-closer.js"
import type { Roster, RosterReader } from "./ports/attendance-roster.js"
import type { MatchReader, MatchRef, MatchWriter } from "./ports/match-store.js"
import type { RotationWriter } from "./ports/rotation-store.js"

/** What the new score changes in a match that already ended. The teams and the next matches stay as they are. */
export class CorrectedResult {
  constructor(
    private readonly rosters: RosterReader,
    private readonly matches: MatchReader,
    private readonly writer: MatchWriter,
    private readonly rotations: RotationWriter,
    private readonly closer: MatchCloser
  ) {}

  async settle(
    ref: MatchRef,
    {
      session,
      match,
      state,
    }: Pick<LockedMatch, "match" | "state"> & Pick<MatchToClose, "session">,
    corrected: readonly MatchEvent[]
  ): Promise<void> {
    if (match.endedAt === null) return
    const roster = await this.rosters.read(ref)
    const after = scoreOf(corrected, match)
    // Chosen for a draw that is no more: another one asks again.
    if (match.queueTeamId !== null && winnerOf(match, after) !== null) {
      await this.rotations.saveQueueTeam(ref, null)
    }
    if (match.status === "finished") {
      const before = scoreOf(state.events, match)
      return this.settleChoice(ref, match, roster, { before, after })
    }
    const status = statusAfterEnd(match.number, roster.teams.length, after)
    if (status === "awaiting_tiebreak") return
    await this.writer.settleMatch(ref, null)
    if (canReopen(match, state.stays)) {
      const endedAt = match.endedAt.getTime()
      await this.closer.close(ref, { session, match, endedAt, roster })
    }
  }

  private async settleChoice(
    ref: MatchRef,
    match: Match,
    { teams }: Roster,
    scores: { readonly before: Score; readonly after: Score }
  ): Promise<void> {
    const choice = choiceAfterCorrection({
      match,
      matches: await this.matches.listMatches(ref),
      teamCount: teams.length,
      ...scores,
    })
    if (choice === "ask") await this.writer.askTiebreak(ref)
    if (choice === "forget") await this.writer.settleMatch(ref, null)
  }
}
