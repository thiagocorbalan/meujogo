import { awaitsNextMatch, scoreOf } from "@meujogo/engines"
import {
  lastFinishedAtOf,
  type MatchSummary,
  type Score,
} from "../domain/match.js"
import type { Session } from "../domain/session.js"
import type {
  Roster,
  RosterPlayer,
  RosterReader,
} from "./ports/attendance-roster.js"
import type { MatchEventReader } from "./ports/match-event-store.js"
import type { MatchReader } from "./ports/match-store.js"
import type { SessionResultReader } from "./ports/session-result-store.js"
import type { SetupReader } from "./ports/setup-store.js"
import type { VestSetReader } from "./ports/vest-set-reader.js"
import type { SessionRef } from "./session-ref.js"
import { describeResult, type ResultView } from "./session-result.js"
import {
  queueOf,
  teamsWithPlayers,
  type TeamWithPlayers,
} from "./session-roster.js"
import { describeSetup, type SetupView } from "./setup-view.js"

export interface Changeover {
  readonly lastFinishedAt: Date
  readonly serverNow: Date
}

export interface MatchResult extends MatchSummary {
  readonly score: Score
}

export interface SessionDescription {
  readonly session: Session
  readonly teams: readonly TeamWithPlayers[]
  readonly queue: readonly RosterPlayer[]
  /** Only while the first match can be set up. */
  readonly setup: SetupView | null
  readonly matches: readonly MatchResult[]
  /** Only while the next match is awaited. */
  readonly changeover: Changeover | null
  /** Only of a closed one. */
  readonly result: ResultView | null
}

export class DescribeSession {
  constructor(
    private readonly rosters: RosterReader,
    private readonly setups: SetupReader,
    private readonly vests: VestSetReader,
    private readonly matches: MatchReader,
    private readonly events: MatchEventReader,
    private readonly results: SessionResultReader,
    private readonly now: () => Date
  ) {}

  async execute(
    groupId: string,
    session: Session,
    serverNow = this.now()
  ): Promise<SessionDescription> {
    const ref = { groupId, sessionId: session.id }
    const roster = await this.rosters.read(ref)
    const matches = await this.matches.listMatches(ref)
    // After the matches: read before the end of one, its last goal would be missing.
    const events = await this.events.listScoringEvents(ref)
    return {
      session,
      teams: teamsWithPlayers(roster),
      queue: queueOf(roster.players),
      setup:
        session.status === "drawn"
          ? await this.readSetup(ref, session, roster)
          : null,
      matches: matches.map((match) => ({
        ...match,
        score: scoreOf(events.get(match.id) ?? [], match),
      })),
      changeover: describeChangeover(session, matches, serverNow),
      result:
        session.status === "closed" ? await this.readResult(ref, roster) : null,
    }
  }

  private async readResult(
    ref: SessionRef,
    { players }: Roster
  ): Promise<ResultView | null> {
    const saved = await this.results.findResult(ref)
    return saved && describeResult(saved, players)
  }

  private async readSetup(
    ref: SessionRef,
    { config }: Session,
    roster: Roster
  ): Promise<SetupView> {
    const saved = await this.setups.readSetup(ref)
    const vestSet = await this.vests.readVestSet(ref)
    return describeSetup({ saved, roster, config, vestSet })
  }
}

function describeChangeover(
  session: Session,
  matches: readonly MatchSummary[],
  serverNow: Date
): Changeover | null {
  const isAwaited =
    session.config.changeoverEnabled && awaitsNextMatch({ ...session, matches })
  const lastFinishedAt = lastFinishedAtOf(matches)
  return isAwaited && lastFinishedAt ? { lastFinishedAt, serverNow } : null
}
