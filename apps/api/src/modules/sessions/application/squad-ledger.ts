import type { SquadMove } from "@meujogo/engines"
import { NotLastEventError } from "../domain/match-errors.js"
import type { Session } from "../domain/session.js"
import {
  hasMoved,
  type PlaceChange,
  type SquadRecord,
} from "../domain/squad-record.js"
import type { Author } from "./attendance-recorder.js"
import type { InjuryLedger } from "./injury-ledger.js"
import { changedPlacesOf } from "./places.js"
import type {
  Roster,
  RosterPlayer,
  RosterReader,
} from "./ports/attendance-roster.js"
import type { AttendanceWriter } from "./ports/attendance-writer.js"
import type { PlayerRegistry } from "./ports/player-registry.js"
import type { SessionRef } from "./session-ref.js"
import {
  countGoalkeepers,
  endOfQueue,
  freePlaceOf,
  measureTeams,
  toAttendanceSession,
  valueOf,
} from "./session-roster.js"
import type { TeamMoves } from "./team-moves.js"

/** The session of the change, and the others that an injury reaches. All of them are locked. */
export interface LockedSessions {
  readonly ref: SessionRef
  readonly session: Session
  readonly notStarted: readonly Session[]
}

/** What an exchange changes in the teams, in the queue and in the registration, and how to give it back. */
export class SquadLedger {
  constructor(
    private readonly rosters: RosterReader,
    private readonly writer: AttendanceWriter,
    private readonly teamMoves: TeamMoves,
    private readonly registry: Pick<PlayerRegistry, "lock">,
    private readonly injuries: InjuryLedger
  ) {}

  async make(
    { ref, session, notStarted }: LockedSessions,
    moves: readonly SquadMove[],
    author: Author
  ): Promise<SquadRecord> {
    if (moves.length === 0) return { places: [], injuredAt: null }
    const { groupId, sessionId } = ref
    const injured = moves.find(({ to }) => to === "injured")
    if (injured) {
      await this.registry.lock({ groupId, playerId: injured.playerId })
    }
    const before = await this.rosters.read(ref)
    const playersById = byId(before)
    for (const move of moves) {
      const player = valueOf(playersById, move.playerId)
      const lastPlace = endOfQueue(before.players)
      await this.apply(move, player, lastPlace, { ref, session, author })
    }
    const places = changedPlacesOf(
      sessionId,
      moves.map(({ playerId }) => playerId),
      { before, after: await this.rosters.read(ref) }
    )
    const wasActive =
      injured &&
      valueOf(playersById, injured.playerId).registration === "active"
    if (!wasActive) return { places, injuredAt: null }
    const injury = { groupId, sessionId, playerId: injured.playerId }
    const reached = await this.injuries.open(injury, notStarted, author)
    return { places: [...places, ...reached], injuredAt: author.at }
  }

  /** Throws `NotLastEventError` when somebody was moved again since then, or took a place that has to be given back. */
  async giveBack(
    { ref, session, notStarted }: LockedSessions,
    playerId: string,
    { places, injuredAt }: SquadRecord,
    author: Author
  ): Promise<void> {
    const { groupId, sessionId } = ref
    if (injuredAt) await this.registry.lock({ groupId, playerId })
    const roster = await this.rosters.read(ref)
    const here = places.filter((place) => place.sessionId === sessionId)
    requireStillThere(here, roster)
    requireRoomInGoal(here, roster, session)
    await this.restore(ref, here, roster, author)
    if (!injuredAt) return
    await this.injuries.takeBack(
      { groupId, sessionId, playerId, injuredAt },
      {
        ...{ notStarted, author },
        places: places.filter((place) => place.sessionId !== sessionId),
      }
    )
  }

  private async apply(
    move: SquadMove,
    player: RosterPlayer,
    lastPlace: number,
    {
      ref,
      session,
      author,
    }: Pick<LockedSessions, "ref" | "session"> & { readonly author: Author }
  ): Promise<void> {
    const place = { ...ref, playerId: player.id }
    switch (move.to) {
      case "team":
        await this.writer.leaveTeam(place, author.at)
        return this.teamMoves.enter(ref, move.teamId, [player.id], author)
      case "queue":
        return this.teamMoves.leaveForQueue(
          ref,
          [player],
          lastPlace,
          session,
          author
        )
      case "injured": {
        const { changedBy, at } = author
        await this.writer.leaveTeam(place, at)
        const answer = { status: "injured", queuePosition: null } as const
        return this.writer.saveAnswer(place, { ...answer, changedBy })
      }
    }
  }

  private async restore(
    ref: SessionRef,
    places: readonly PlaceChange[],
    { players }: Roster,
    author: Author
  ): Promise<void> {
    const { groupId, sessionId } = ref
    const movedIds = places.map(({ playerId }) => playerId)
    const others = players.filter(({ id }) => !movedIds.includes(id))
    const refOf = (playerId: string) => ({ groupId, sessionId, playerId })
    for (const { playerId } of places) {
      await this.writer.leaveTeam(refOf(playerId), author.at)
    }
    for (const { playerId, before } of places) {
      if (before.teamId === null) continue
      await this.teamMoves.enter(ref, before.teamId, [playerId], author)
    }
    // Only now is the place in the queue of who went back to a team free.
    for (const { playerId, before } of places) {
      if (before.teamId !== null) continue
      const { answer: status, queuePosition } = before
      if (status === null) {
        await this.writer.eraseAnswer(refOf(playerId))
        continue
      }
      await this.writer.saveAnswer(refOf(playerId), {
        status,
        queuePosition:
          status === "queued" ? freePlaceOf(others, queuePosition) : null,
        changedBy: author.changedBy,
      })
    }
  }
}

function requireStillThere(
  places: readonly PlaceChange[],
  roster: Roster
): void {
  const playersById = byId(roster)
  const sizes = new Map(measureTeams(roster).map(({ id, size }) => [id, size]))
  const isGone = places.some(
    ({ playerId, before, after, previousTeamSize }) =>
      hasMoved(after, valueOf(playersById, playerId)) ||
      // Somebody else took the place.
      (before.teamId !== null &&
        (sizes.get(before.teamId) ?? 0) > (previousTeamSize ?? 0))
  )
  if (isGone) throw new NotLastEventError()
}

/** Another goalkeeper may have confirmed since then. */
function requireRoomInGoal(
  places: readonly PlaceChange[],
  { players }: Roster,
  session: Session
): void {
  const { goalkeeperLimit, ...rule } = toAttendanceSession(session)
  if (goalkeeperLimit === null) return
  const answers = new Map(
    places.map(({ playerId, before }) => [playerId, before.answer])
  )
  const restored = players.map((player) => ({
    ...player,
    answer: answers.has(player.id)
      ? (answers.get(player.id) ?? null)
      : player.answer,
  }))
  const count = countGoalkeepers(restored, rule)
  if (count > goalkeeperLimit && count > countGoalkeepers(players, rule)) {
    throw new NotLastEventError()
  }
}

function byId({ players }: Roster): Map<string, RosterPlayer> {
  return new Map(players.map((player) => [player.id, player]))
}
