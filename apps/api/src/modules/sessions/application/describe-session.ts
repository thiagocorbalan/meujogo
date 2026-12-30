import {
  lastFinishedAtOf,
  openMatchOf,
  type MatchSummary,
} from "../domain/match.js"
import type { Session } from "../domain/session.js"
import type {
  Roster,
  RosterPlayer,
  RosterReader,
} from "./ports/attendance-roster.js"
import type { MatchReader } from "./ports/match-store.js"
import type { SetupReader } from "./ports/setup-store.js"
import type { VestSetReader } from "./ports/vest-set-reader.js"
import type { SessionRef } from "./session-ref.js"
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

export interface SessionDescription {
  readonly teams: readonly TeamWithPlayers[]
  readonly queue: readonly RosterPlayer[]
  /** Only while the first match can be set up. */
  readonly setup: SetupView | null
  readonly matches: readonly MatchSummary[]
  /** Only while the next match is awaited. */
  readonly changeover: Changeover | null
}

export class DescribeSession {
  constructor(
    private readonly rosters: RosterReader,
    private readonly setups: SetupReader,
    private readonly vests: VestSetReader,
    private readonly matches: MatchReader,
    private readonly now: () => Date
  ) {}

  async execute(
    groupId: string,
    session: Session
  ): Promise<SessionDescription> {
    const ref = { groupId, sessionId: session.id }
    const roster = await this.rosters.read(ref)
    const matches = await this.matches.listMatches(ref)
    return {
      teams: teamsWithPlayers(roster),
      queue: queueOf(roster.players),
      setup:
        session.status === "drawn"
          ? await this.readSetup(ref, session, roster)
          : null,
      matches,
      changeover: this.describeChangeover(session, matches),
    }
  }

  private describeChangeover(
    { status, config, plannedMatches }: Session,
    matches: readonly MatchSummary[]
  ): Changeover | null {
    const isAwaited =
      status === "in_progress" &&
      config.changeoverEnabled &&
      matches.length < plannedMatches &&
      !openMatchOf(matches)
    const lastFinishedAt = lastFinishedAtOf(matches)
    return isAwaited && lastFinishedAt
      ? { lastFinishedAt, serverNow: this.now() }
      : null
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
