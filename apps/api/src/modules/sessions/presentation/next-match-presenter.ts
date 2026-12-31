import { Inject, Injectable } from "@nestjs/common"
import {
  nextMatchSchema,
  type NextMatch as NextMatchResponse,
} from "@meujogo/shared"
import type { GroupRole } from "../../../kernel/group-role.js"
import { IMAGE_STORE, type ImageStore } from "../../../kernel/image-store.js"
import { GetNextMatch } from "../application/get-next-match.js"
import type { RosterPlayer } from "../application/ports/attendance-roster.js"
import type { SessionRef } from "../application/session-ref.js"
import type { MatchTeams } from "../domain/match.js"
import { toPlayerResponse } from "./player-response.js"
import { toGoalsResponse } from "./setup-response.js"

@Injectable()
export class NextMatchPresenter {
  constructor(
    private readonly getNextMatch: GetNextMatch,
    @Inject(IMAGE_STORE) private readonly images: ImageStore
  ) {}

  /** The schema is what keeps the account and the attributes from leaving. */
  async show(
    ref: SessionRef,
    { userId, role }: { readonly userId: string; readonly role: GroupRole },
    teams?: MatchTeams
  ): Promise<NextMatchResponse> {
    const view = await this.getNextMatch.execute({ ...ref, role, teams })
    const { rotation, newTeam, goals } = view
    const toResponse = (player: RosterPlayer) =>
      toPlayerResponse(player, { userId, images: this.images })
    return nextMatchSchema.parse({
      ...view,
      queue: view.queue.map(toResponse),
      rotation: rotation && {
        ...rotation,
        entering: rotation.entering.map(toResponse),
        canLeave: rotation.canLeave.map(toResponse),
      },
      newTeam: newTeam && {
        ...newTeam,
        players: newTeam.players.map(toResponse),
      },
      goals: goals && toGoalsResponse(goals, toResponse),
      changeoverEndsAt: view.changeoverEndsAt?.toISOString() ?? null,
      serverNow: view.serverNow.toISOString(),
    })
  }
}
