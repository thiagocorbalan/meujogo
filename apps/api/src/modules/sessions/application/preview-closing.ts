import type { TeamStanding } from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { hasMinimumRole, type GroupRole } from "../../../kernel/group-role.js"
import type { ReadSnapshot } from "../../../kernel/read-snapshot.js"
import { usesAttributes } from "../../../kernel/uses-attributes.js"
import { requireClosable } from "../domain/closing.js"
import type { Session } from "../domain/session.js"
import type {
  Roster,
  RosterPlayer,
  RosterReader,
} from "./ports/attendance-roster.js"
import type { ClosingReader } from "./ports/closing-reader.js"
import type { MatchEventReader } from "./ports/match-event-store.js"
import type { MatchReader } from "./ports/match-store.js"
import type { SessionFinder } from "./ports/session-finder.js"
import type { SessionResultReader } from "./ports/session-result-store.js"
import type { SessionRef } from "./session-ref.js"
import { playerIdsOf, resultOf, type Stay } from "./session-result.js"

export interface ClosingPreviewView {
  readonly standings: readonly TeamStanding[]
  /** `null` for who cannot see it. */
  readonly unratedPlayers: readonly RosterPlayer[] | null
}

interface Night {
  readonly session: Session
  readonly roster: Roster
  readonly stays: readonly Stay[]
}

/** What the closing would save now or, of a closed session, what it saved. */
export class PreviewClosing {
  constructor(
    private readonly snapshot: ReadSnapshot,
    private readonly sessions: SessionFinder,
    private readonly matches: Pick<MatchReader, "listMatches">,
    private readonly closing: ClosingReader,
    private readonly rosters: RosterReader,
    private readonly events: Pick<MatchEventReader, "listScoringEvents">,
    private readonly results: SessionResultReader
  ) {}

  execute({
    role,
    ...ref
  }: SessionRef & { readonly role: GroupRole }): Promise<ClosingPreviewView> {
    return this.snapshot.inSnapshot(() => this.read(ref, role))
  }

  private async read(
    ref: SessionRef,
    role: GroupRole
  ): Promise<ClosingPreviewView> {
    const session = await this.sessions.find(ref)
    if (!session) throw new NotFoundError()
    const matches = await this.matches.listMatches(ref)
    const isClosed = session.status === "closed"
    if (!isClosed) requireClosable(role, session, matches)

    const stays = await this.closing.listStays(ref)
    const roster = await this.rosters.read(ref)
    const { standings } = isClosed
      ? await this.readSaved(ref)
      : resultOf({
          ...roster,
          config: session.config,
          matches,
          stays,
          events: await this.events.listScoringEvents(ref),
        })
    return {
      standings,
      unratedPlayers: hasMinimumRole(role, "admin")
        ? await this.listUnrated(ref, { session, roster, stays })
        : null,
    }
  }

  private async readSaved(ref: SessionRef) {
    const saved = await this.results.findResult(ref)
    if (!saved) throw new Error("Closed session without a result")
    return saved
  }

  private async listUnrated(
    { groupId }: SessionRef,
    { session, roster, stays }: Night
  ): Promise<RosterPlayer[]> {
    const unratedIds = await this.closing.listUnratedIds(groupId)
    const playedIds = playerIdsOf(stays)
    return roster.players.filter(
      (player) =>
        playedIds.has(player.id) &&
        unratedIds.has(player.id) &&
        player.registration !== "inactive" &&
        usesAttributes(player, session.config.goalkeeperMode)
    )
  }
}
