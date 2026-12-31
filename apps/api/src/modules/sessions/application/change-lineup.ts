import {
  applyMatchCommand,
  findUnvoidedEvent,
  isLineupEvent,
  originOf,
  squadMovesOf,
  type FieldTeams,
  type LineupCommand,
  type LineupEvent,
  type MatchSquad,
  type MatchState,
  type PlayerOrigin,
  type Squad,
  type SquadMove,
} from "@meujogo/engines"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { requireEventsWithinLimit } from "../domain/match.js"
import type { SquadRecord } from "../domain/squad-record.js"
import type { LineupNews } from "./lineup-news.js"
import type {
  LockedMatchLoader,
  MatchWithGames,
} from "./locked-match-loader.js"
import { requireAccepted } from "./match-refusal-errors.js"
import { reservedGoalkeepersOf, squadOf } from "./match-squad.js"
import { participationChangesOf } from "./participation-changes.js"
import type { RosterReader } from "./ports/attendance-roster.js"
import type { MatchEventWriter } from "./ports/match-event-store.js"
import type { MatchRef, MatchWriter } from "./ports/match-store.js"
import type { SetupReader } from "./ports/setup-store.js"
import type { SquadLedger } from "./squad-ledger.js"

/** The device does not say who can enter: the server reads it. */
export type LineupRequest = LineupCommand extends infer Command
  ? Command extends LineupCommand
    ? Omit<Command, "squad">
    : never
  : never

/** Changes who is on the field of a match that is played. */
export class ChangeLineup {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly matches: LockedMatchLoader,
    private readonly rosters: RosterReader,
    private readonly setups: SetupReader,
    private readonly writer: MatchWriter,
    private readonly events: MatchEventWriter,
    private readonly ledger: SquadLedger,
    private readonly news: LineupNews
  ) {}

  /** An event that the match already has stays as it was, and moves nobody again. */
  async execute(
    { userId, ...ref }: MatchRef & { readonly userId: string },
    request: LineupRequest
  ): Promise<void> {
    const recorded = await this.transactions.run(async () => {
      const locked = await this.matches.loadFor(request.type, ref)
      const { state, now } = locked
      const squad = await this.readSquad(ref, locked)
      const changed = requireAccepted(
        applyMatchCommand(state, { ...request, squad }, now.getTime())
      )
      if (changed === state) return null
      requireEventsWithinLimit(changed.events.length)
      const event = lineupEventOf(changed, request.clientEventId)
      return this.write(ref, { locked, changed, event, squad, userId })
    })
    if (recorded) this.news.matchChanged(ref, recorded)
  }

  private async write(
    ref: MatchRef,
    {
      locked,
      changed,
      event,
      squad,
      userId,
    }: {
      readonly locked: MatchWithGames
      readonly changed: MatchState
      readonly event: LineupEvent
      readonly squad: Squad
      readonly userId: string
    }
  ): Promise<SquadRecord> {
    const { state, session, notStarted, now } = locked
    const { groupId, sessionId } = ref
    const record = await this.ledger.make(
      { ref: { groupId, sessionId }, session, notStarted },
      movesOf(event, squad, state.teams),
      { changedBy: userId, at: now }
    )
    await this.writer.saveParticipations(
      ref,
      participationChangesOf(state.stays, changed.stays)
    )
    const hasRecord = record.places.length > 0 || record.injuredAt !== null
    await this.events.recordEvent(ref, event, {
      recordedBy: userId,
      recordedAt: now,
      squad: hasRecord ? record : undefined,
    })
    return record
  }

  private async readSquad(
    { groupId, sessionId }: MatchRef,
    { session: { config }, state }: MatchWithGames
  ): Promise<MatchSquad> {
    const ref = { groupId, sessionId }
    const roster = await this.rosters.read(ref)
    const saved = await this.setups.readSetup(ref)
    const reserved = reservedGoalkeepersOf(saved, roster, config, state.teams)
    return {
      ...squadOf(roster, config, reserved),
      playersPerTeam: config.fieldPlayersPerTeam,
    }
  }
}

function lineupEventOf({ events }: MatchState, eventId: string): LineupEvent {
  const event = findUnvoidedEvent(events, eventId)
  if (!event || !isLineupEvent(event)) {
    throw new Error("Accepted event was not recorded")
  }
  return event
}

/** Who changes the goalkeeper only changes the match. */
function movesOf(
  event: LineupEvent,
  squad: Squad,
  teams: FieldTeams
): SquadMove[] {
  if (event.type === "goalkeeper_change") return []
  const { playerId, relatedPlayerId, teamId } = event
  const leaving = squad.players.find((player) => player.playerId === playerId)
  return squadMovesOf({
    kind: kindOf(event),
    teamId,
    leaving: { playerId, teamId: leaving?.teamId ?? null },
    entering:
      relatedPlayerId === null
        ? null
        : {
            playerId: relatedPlayerId,
            origin: requireOrigin(originOf(squad, relatedPlayerId, teams)),
          },
  })
}

function kindOf(
  event: Exclude<LineupEvent, { type: "goalkeeper_change" }>
): "temporary" | "permanent" | "injury" {
  if (event.type === "injury") return "injury"
  return event.isTemporary ? "temporary" : "permanent"
}

function requireOrigin(origin: PlayerOrigin | null): PlayerOrigin {
  if (!origin) throw new Error("Accepted player has no origin")
  return origin
}
