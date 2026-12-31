import {
  GOALKEEPER_REFUSALS,
  awaitsNextMatch,
  changeGoalkeeper,
  teamDefendedBy,
  type FieldTeams,
  type GoalkeeperAssignment,
  type GoalkeeperChangeEvent,
  type GoalkeeperSlot,
} from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { InvalidMatchRequestError } from "../domain/match-errors.js"
import {
  requireBetweenMatches,
  requireEventsWithinLimit,
  type MatchSummary,
} from "../domain/match.js"
import { InvalidTransitionError } from "../domain/session-errors.js"
import type { Session } from "../domain/session.js"
import { errorOf } from "./match-refusal-errors.js"
import type { Roster, RosterReader } from "./ports/attendance-roster.js"
import type {
  MatchEventReader,
  MatchEventWriter,
} from "./ports/match-event-store.js"
import type { MatchReader, MatchRef } from "./ports/match-store.js"
import type { SessionLock } from "./ports/session-lock.js"
import type { SetupReader, SetupWriter } from "./ports/setup-store.js"
import { sessionPlayersOf } from "./session-players.js"
import type { SessionRef } from "./session-ref.js"
import { currentGoalkeepers, teamOutsideSession } from "./setup-goalkeepers.js"

export interface NextGoalkeeper {
  readonly clientEventId: string
  readonly slot: GoalkeeperSlot
  readonly outPlayerId?: string | undefined
  readonly inPlayerId: string
  readonly replacementPlayerId?: string | undefined
  /** The teams that are about to play, which may not be the suggested ones. */
  readonly nextMatch: FieldTeams
}

/** Chooses who defends a goal in the match that comes next. The last one keeps the event. */
export class ChangeNextGoalkeeper {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly rosters: RosterReader,
    private readonly setups: SetupReader,
    private readonly writer: SetupWriter,
    private readonly matches: MatchReader,
    private readonly events: MatchEventReader,
    private readonly recorder: MatchEventWriter,
    private readonly now: () => Date,
    private readonly updates: LiveUpdates
  ) {}

  async execute(
    { userId, ...ref }: SessionRef & { readonly userId: string },
    change: NextGoalkeeper
  ): Promise<void> {
    const changed = await this.transactions.run(async () => {
      const session = await this.sessions.lock(ref)
      if (!session) throw new NotFoundError()
      if (await this.events.hasEvent(ref, change.clientEventId)) return null
      const last = await this.requireLastMatch(ref, session)
      const roster = await this.rosters.read(ref)
      const goneTeam = teamOutsideSession(change.nextMatch, roster)
      if (goneTeam) throw new InvalidMatchRequestError(goneTeam)

      const saved = await this.setups.readSetup(ref)
      const { firstMatch = change.nextMatch, goalkeepers = [] } = saved ?? {}
      const { assignments } = currentGoalkeepers(
        { firstMatch: change.nextMatch, goalkeepers },
        roster,
        session.config
      )
      await this.writer.saveSetup(ref, {
        firstMatch,
        goalkeepers: assignmentsAfter(change, assignments, roster, session),
      })
      await this.record(last, change, userId)
      return last
    })
    if (changed) {
      this.updates.publish({ ...changed, changes: ["teams", "match"] })
    }
  }

  private async requireLastMatch(
    ref: SessionRef,
    session: Session
  ): Promise<MatchRef> {
    const matches = await this.matches.listMatches(ref)
    requireBetweenMatches(session, matches)
    const last: MatchSummary | undefined = matches.at(-1)
    if (!last || !awaitsNextMatch({ ...session, matches })) {
      throw new InvalidTransitionError()
    }
    return { ...ref, matchId: last.id }
  }

  private async record(
    match: MatchRef,
    change: NextGoalkeeper,
    userId: string
  ): Promise<void> {
    const recorded = await this.events.listEvents(match)
    requireEventsWithinLimit(recorded.length + 1)
    await this.recorder.recordEvent(match, eventOf(change), {
      recordedBy: userId,
      recordedAt: this.now(),
    })
  }
}

function assignmentsAfter(
  {
    slot,
    outPlayerId,
    inPlayerId,
    replacementPlayerId,
    nextMatch,
  }: NextGoalkeeper,
  assignments: readonly GoalkeeperAssignment[],
  { players, teams }: Roster,
  { config }: Session
): GoalkeeperAssignment[] {
  const situations = sessionPlayersOf(players, config, nextMatch)
  const outcome = changeGoalkeeper({
    ...{ slot, outPlayerId, inPlayerId, assignments },
    mode: config.goalkeeperMode,
    teamIds: teams.map(({ id }) => id),
    match: nextMatch,
    players: situations,
    replacementId: replacementPlayerId,
    isMatchRunning: false,
  })
  if (!outcome.accepted) throw errorOf(GOALKEEPER_REFUSALS[outcome.refusal])
  // The match does not start with a goalkeeper who left the line without anybody.
  const leavesTheLine = situations.some(
    ({ id, situation }) => id === inPlayerId && situation === "on_field"
  )
  if (leavesTheLine && replacementPlayerId === undefined) {
    throw new InvalidMatchRequestError("replacementPlayerId")
  }
  return outcome.assignments
}

function eventOf(change: NextGoalkeeper): GoalkeeperChangeEvent {
  const { clientEventId, slot, nextMatch } = change
  const teamId =
    "teamId" in slot ? slot.teamId : teamDefendedBy(slot, nextMatch)
  if (teamId === undefined) throw new Error("A side without a team")
  return {
    ...{ type: "goalkeeper_change", clientEventId, slot, teamId },
    minuteS: null,
    playerId: change.inPlayerId,
    relatedPlayerId: change.outPlayerId ?? null,
    replacementPlayerId: change.replacementPlayerId ?? null,
    isBetweenMatches: true,
    isVoided: false,
  }
}
