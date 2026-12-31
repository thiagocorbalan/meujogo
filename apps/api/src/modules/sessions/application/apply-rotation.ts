import {
  applyLeftoverRotation,
  type LeftoverMove,
  type LeftoverRotationReady,
} from "@meujogo/engines"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import { InvalidMatchRequestError } from "../domain/match-errors.js"
import { requireLastMatch, requireSeenEntering } from "../domain/next-match.js"
import {
  QueueTeamMissingError,
  RotationAlreadyAppliedError,
  WrongLeavingCountError,
} from "../domain/rotation-errors.js"
import { InvalidTransitionError } from "../domain/session-errors.js"
import type { BetweenMatches, BetweenMatchesReader } from "./between-matches.js"
import type { Roster, RosterPlayer } from "./ports/attendance-roster.js"
import type { MatchRef } from "./ports/match-store.js"
import type { RotationReader, RotationWriter } from "./ports/rotation-store.js"
import type { SessionLock } from "./ports/session-lock.js"
import { endOfQueue, valueOf } from "./session-roster.js"
import type { TeamMoves } from "./team-moves.js"

export interface RotationChoice {
  readonly leavingPlayerIds: readonly string[]
  /** Who the person saw entering, in order. */
  readonly enteringPlayerIds: readonly string[]
  readonly changedBy: string
}

/** The queue enters a team, and whoever was chosen goes to the end of it. */
export class ApplyRotation {
  constructor(
    private readonly transactions: TransactionRunner,
    private readonly sessions: SessionLock,
    private readonly between: BetweenMatchesReader,
    private readonly reader: RotationReader,
    private readonly writer: RotationWriter,
    private readonly teamMoves: TeamMoves,
    private readonly now: () => Date,
    private readonly updates: LiveUpdates
  ) {}

  async execute(
    { groupId, sessionId, matchId }: MatchRef,
    choice: RotationChoice
  ): Promise<void> {
    const { leavingPlayerIds, enteringPlayerIds, changedBy } = choice
    const sessionRef = { groupId, sessionId }
    const ref = { ...sessionRef, matchId }
    const hasChanged = await this.transactions.run(async () => {
      const session = await this.sessions.lock(sessionRef)
      if (!session) throw new NotFoundError()
      const between = await this.between.read(sessionRef, session)
      if (!between.matches.some(({ id }) => id === matchId)) {
        throw new NotFoundError()
      }
      const applied = await this.reader.listMoves(ref)
      if (applied.length > 0) {
        if (isSameChoice(applied, choice)) return false
        throw new RotationAlreadyAppliedError()
      }
      requireLastMatch(between.matches, matchId)

      const { roster } = between
      const rotation = requireReady(between)
      requireSeenEntering(rotation.enteringPlayerIds, enteringPlayerIds)
      const moves = movesOf(rotation, roster, leavingPlayerIds)
      const author = { changedBy, at: this.now() }
      await this.teamMoves.enter(
        sessionRef,
        rotation.teamId,
        rotation.enteringPlayerIds,
        author
      )
      await this.teamMoves.leaveForQueue(
        sessionRef,
        playersOf(roster, leavingPlayerIds),
        endOfQueue(roster.players),
        session,
        author
      )
      await this.writer.saveMoves(ref, moves)
      return true
    })
    if (hasChanged) {
      this.updates.publish({ ...sessionRef, changes: ["attendance", "teams"] })
    }
  }
}

function isSameChoice(
  applied: readonly LeftoverMove[],
  { leavingPlayerIds, enteringPlayerIds }: RotationChoice
): boolean {
  return (
    applied.length === leavingPlayerIds.length &&
    applied.length === enteringPlayerIds.length &&
    applied.every(
      ({ playerInId, playerOutId }) =>
        enteringPlayerIds.includes(playerInId) &&
        leavingPlayerIds.includes(playerOutId)
    )
  )
}

function requireReady({
  rotation,
}: Pick<BetweenMatches, "rotation">): LeftoverRotationReady {
  switch (rotation.status) {
    case "ready":
      return rotation
    case "queue_team_missing":
      throw new QueueTeamMissingError()
    case "nothing_to_do":
      throw new InvalidTransitionError()
  }
}

function movesOf(
  rotation: LeftoverRotationReady,
  { players }: Roster,
  leavingPlayerIds: readonly string[]
): LeftoverMove[] {
  const outcome = applyLeftoverRotation({
    rotation,
    teamPlayerIds: players
      .filter(({ teamId }) => teamId === rotation.teamId)
      .map(({ id }) => id),
    leavingPlayerIds,
  })
  if (outcome.accepted) return outcome.moves
  if (outcome.refusal === "wrong_leaving_count") {
    throw new WrongLeavingCountError(rotation.leavingCount)
  }
  throw new InvalidMatchRequestError("leavingPlayerIds")
}

function playersOf(
  { players }: Roster,
  playerIds: readonly string[]
): RosterPlayer[] {
  const byId = new Map(players.map((player) => [player.id, player]))
  return playerIds.map((id) => valueOf(byId, id))
}
