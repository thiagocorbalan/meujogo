import type { LiveUpdates } from "../../../kernel/live-updates.js"
import type { OpenGames } from "../../../kernel/open-games.js"
import { subjectsOf, type SquadRecord } from "../domain/squad-record.js"
import type { MatchRef } from "./ports/match-store.js"
import type { SessionRef } from "./session-ref.js"

/** An injury reaches every open game of the group, this one too, and is told only once. */
export class LineupNews {
  constructor(
    private readonly updates: LiveUpdates,
    private readonly openGames: OpenGames
  ) {}

  matchChanged(ref: MatchRef, { places, injuredAt }: SquadRecord): void {
    if (injuredAt) return this.openGames.playersChanged(ref.groupId)
    const changes = ["match" as const, ...subjectsOf(places)]
    this.updates.publish({ ...ref, changes })
  }

  squadChanged(ref: SessionRef, { places, injuredAt }: SquadRecord): void {
    if (injuredAt) return this.openGames.playersChanged(ref.groupId)
    this.updates.publish({ ...ref, changes: subjectsOf(places) })
  }
}
