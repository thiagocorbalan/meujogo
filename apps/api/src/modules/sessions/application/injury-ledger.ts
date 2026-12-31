import { carryOver } from "../domain/attendance.js"
import type { Session } from "../domain/session.js"
import { hasMoved, type PlaceChange } from "../domain/squad-record.js"
import {
  countOtherGoalkeepers,
  type AttendanceRecorder,
  type Author,
} from "./attendance-recorder.js"
import { changedPlacesOf } from "./places.js"
import type { AttendanceWriter } from "./ports/attendance-writer.js"
import type { Injury, PlayerRegistry } from "./ports/player-registry.js"
import {
  freePlaceOf,
  measureTeams,
  toAttendanceSession,
} from "./session-roster.js"
import type { TeamMoves } from "./team-moves.js"

/** The injury in the registration, and in the games that have not started. The player is locked. */
export class InjuryLedger {
  constructor(
    private readonly recorder: AttendanceRecorder,
    private readonly writer: AttendanceWriter,
    private readonly teamMoves: TeamMoves,
    private readonly registry: PlayerRegistry
  ) {}

  async open(
    injury: Omit<Injury, "injuredAt">,
    sessions: readonly Session[],
    author: Author
  ): Promise<PlaceChange[]> {
    const { groupId, playerId } = injury
    const player = { groupId, playerId }
    const places: PlaceChange[] = []
    for (const session of sessions) {
      const { roster: before } = await this.recorder.find(player, session.id)
      await this.recorder.carryOver(player, [session], "injured", author)
      const { roster: after } = await this.recorder.find(player, session.id)
      places.push(...changedPlacesOf(session.id, [playerId], { before, after }))
    }
    await this.registry.saveStatus(player, "injured")
    await this.registry.openInjury({ ...injury, injuredAt: author.at })
    return places
  }

  /** Whoever recovered since then, or left the group, stays as they are. */
  async takeBack(
    injury: Injury,
    {
      notStarted,
      places,
      author,
    }: {
      readonly notStarted: readonly Session[]
      readonly places: readonly PlaceChange[]
      readonly author: Author
    }
  ): Promise<void> {
    const { groupId, playerId, sessionId } = injury
    const player = { groupId, playerId }
    const wasOpen = await this.registry.eraseInjury(injury)
    const found = await this.recorder.find(player, sessionId)
    if (!wasOpen || found.player.registration !== "injured") return
    for (const session of notStarted) {
      const place = places.find((one) => one.sessionId === session.id)
      if (place) await this.restore(session, place, player, author)
    }
    await this.registry.saveStatus(player, "active")
  }

  private async restore(
    session: Session,
    { before, after, previousTeamSize }: PlaceChange,
    player: { readonly groupId: string; readonly playerId: string },
    author: Author
  ): Promise<void> {
    const found = await this.recorder.find(player, session.id)
    if (hasMoved(after, found.player)) return
    const ref = { ...player, sessionId: session.id }
    const team = measureTeams(found.roster).find(
      ({ id }) => id === before.teamId
    )
    if (team && team.size <= (previousTeamSize ?? 0)) {
      return this.teamMoves.enter(ref, team.id, [player.playerId], author)
    }

    // The teams may have been drawn or undone since then.
    const place = carryOver("active", {
      player: found.player,
      session: toAttendanceSession(session),
      otherGoalkeepers: countOtherGoalkeepers(found, session),
    })
    if (place === null) return this.writer.eraseAnswer(ref)
    // Who already waited does not pass ahead of the others.
    const answer = before.answer === "queued" ? "queued" : place
    await this.writer.saveAnswer(ref, {
      status: answer,
      queuePosition:
        answer === "queued"
          ? freePlaceOf(found.roster.players, before.queuePosition)
          : null,
      changedBy: author.changedBy,
    })
  }
}
