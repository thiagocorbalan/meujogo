import type { Session } from "../domain/session.js"
import type {
  Roster,
  RosterPlayer,
  RosterReader,
} from "./ports/attendance-roster.js"
import type { SetupReader } from "./ports/setup-store.js"
import type { VestSetReader } from "./ports/vest-set-reader.js"
import type { SessionRef } from "./session-ref.js"
import {
  queueOf,
  teamsWithPlayers,
  type TeamWithPlayers,
} from "./session-roster.js"
import { describeSetup, type SetupView } from "./setup-view.js"

export interface SessionDescription {
  readonly teams: readonly TeamWithPlayers[]
  readonly queue: readonly RosterPlayer[]
  /** Only while the first match can be set up. */
  readonly setup: SetupView | null
}

export class DescribeSession {
  constructor(
    private readonly rosters: RosterReader,
    private readonly setups: SetupReader,
    private readonly vests: VestSetReader
  ) {}

  async execute(
    groupId: string,
    session: Session
  ): Promise<SessionDescription> {
    const ref = { groupId, sessionId: session.id }
    const roster = await this.rosters.read(ref)
    return {
      teams: teamsWithPlayers(roster),
      queue: queueOf(roster.players),
      setup:
        session.status === "drawn"
          ? await this.describeSetup(ref, session, roster)
          : null,
    }
  }

  private async describeSetup(
    ref: SessionRef,
    { config }: Session,
    roster: Roster
  ): Promise<SetupView> {
    const saved = await this.setups.readSetup(ref)
    const vestSet = await this.vests.readVestSet(ref)
    return describeSetup({ saved, roster, config, vestSet })
  }
}
