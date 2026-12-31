import type { MatchEvent, MatchState } from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { Match } from "../domain/match.js"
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
import type { SessionWithGames, SquadLock } from "./squad-lock.js"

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

export type MatchWithGames = LockedMatch & SessionWithGames

/** What a command of the match starts from. Nobody else changes it until the transaction ends. */
export class LockedMatchLoader {
  constructor(
    private readonly squads: SquadLock,
    private readonly matches: MatchReader,
    private readonly events: MatchEventReader,
    private readonly now: () => Date
  ) {}

  async load(ref: MatchRef): Promise<LockedMatch> {
    return this.read(ref, await this.squads.lock(ref))
  }

  /** Locks for the type of the event, which is not known when nobody has seen it yet. */
  async loadFor(
    type: MatchEvent["type"] | undefined,
    ref: MatchRef
  ): Promise<MatchWithGames> {
    const locked =
      type === "injury"
        ? await this.squads.lockForInjury(ref)
        : await this.squads.lock(ref)
    const { notStarted } = locked
    return { ...(await this.read(ref, locked)), notStarted }
  }

  private async read(
    ref: MatchRef,
    { session }: Pick<SessionWithGames, "session">
  ): Promise<LockedMatch> {
    const match = await this.matches.findMatch(ref)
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
