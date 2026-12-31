import type { MatchEvent, MatchState } from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { Match } from "../domain/match.js"
import { hasNotStarted } from "../domain/session-status.js"
import type { Session } from "../domain/session.js"
import { toClock } from "./match-clock.js"
import type {
  MatchEventReader,
  StoredEvent,
} from "./ports/match-event-store.js"
import type {
  MatchReader,
  MatchRef,
  Participation,
} from "./ports/match-store.js"
import type { OpenSessionsLock, SessionLock } from "./ports/session-lock.js"

interface LockedState extends MatchState {
  readonly stays: readonly Participation[]
  readonly events: readonly StoredEvent[]
}

export interface LockedMatch {
  readonly session: Session
  readonly match: Match
  /** Without what can be undone, which depends on who asks. */
  readonly state: LockedState
  readonly now: Date
}

export interface MatchWithGames extends LockedMatch {
  /** The other games of the group that an injury reaches, and none for the rest. */
  readonly notStarted: readonly Session[]
}

/** What a command of the match starts from. Nobody else changes it until the transaction ends. */
export class LockedMatchLoader {
  constructor(
    private readonly sessions: SessionLock,
    private readonly openSessions: OpenSessionsLock,
    private readonly matches: MatchReader,
    private readonly events: MatchEventReader,
    private readonly now: () => Date
  ) {}

  async load(ref: MatchRef): Promise<LockedMatch> {
    return this.read(ref, await this.sessions.lock(ref))
  }

  /** With the games that have not started, for the one type that reaches them. */
  async loadFor(
    type: MatchEvent["type"],
    ref: MatchRef
  ): Promise<MatchWithGames> {
    return type === "injury"
      ? this.loadWithNotStarted(ref)
      : { ...(await this.load(ref)), notStarted: [] }
  }

  private async loadWithNotStarted(ref: MatchRef): Promise<MatchWithGames> {
    const locked = await this.openSessions.lockWithNotStarted(ref)
    const session = locked.find(({ id }) => id === ref.sessionId)
    return {
      ...(await this.read(ref, session ?? null)),
      notStarted: locked.filter(
        ({ id, status }) => id !== ref.sessionId && hasNotStarted(status)
      ),
    }
  }

  private async read(
    ref: MatchRef,
    session: Session | null
  ): Promise<LockedMatch> {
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
