import type { MatchState } from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { Match } from "../domain/match.js"
import type { Session } from "../domain/session.js"
import { toClock } from "./match-clock.js"
import type {
  MatchEventReader,
  StoredEvent,
} from "./ports/match-event-store.js"
import type { MatchReader, MatchRef } from "./ports/match-store.js"
import type { SessionLock } from "./ports/session-lock.js"

interface LockedState extends MatchState {
  readonly events: readonly StoredEvent[]
}

export interface LockedMatch {
  readonly session: Session
  readonly match: Match
  /** Without what can be undone, which depends on who asks. */
  readonly state: LockedState
  readonly now: Date
}

/** What a command of the match starts from. Nobody else changes it until the transaction ends. */
export class LockedMatchLoader {
  constructor(
    private readonly sessions: SessionLock,
    private readonly matches: MatchReader,
    private readonly events: MatchEventReader,
    private readonly now: () => Date
  ) {}

  async load(ref: MatchRef): Promise<LockedMatch> {
    const session = await this.sessions.lock(ref)
    const match = session && (await this.matches.findMatch(ref))
    if (!match) throw new NotFoundError()
    const { teamAId, teamBId } = match
    return {
      session,
      match,
      state: {
        teams: { teamAId, teamBId },
        stays: await this.matches.listParticipations(ref),
        events: await this.events.listEvents(ref),
        clock: toClock(match),
        assistsEnabled: session.config.assistsEnabled,
        undoableEventId: null,
      },
      now: this.now(),
    }
  }
}
