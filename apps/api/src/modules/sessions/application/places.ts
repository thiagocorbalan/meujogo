import {
  hasMoved,
  type PlaceChange,
  type SquadPlace,
} from "../domain/squad-record.js"
import type { Roster } from "./ports/attendance-roster.js"
import { measureTeams } from "./session-roster.js"

/** Only of who is in another place. */
export function changedPlacesOf(
  sessionId: string,
  playerIds: readonly string[],
  rosters: { readonly before: Roster; readonly after: Roster }
): PlaceChange[] {
  const sizes = new Map(
    measureTeams(rosters.after).map(({ id, size }) => [id, size])
  )
  return playerIds.flatMap((playerId) => {
    const before = placeIn(rosters.before, playerId)
    const after = placeIn(rosters.after, playerId)
    if (!hasMoved(before, after)) return []
    const previousTeamSize =
      before.teamId === null ? null : (sizes.get(before.teamId) ?? null)
    return [{ sessionId, playerId, before, after, previousTeamSize }]
  })
}

function placeIn({ players }: Roster, playerId: string): SquadPlace {
  const player = players.find(({ id }) => id === playerId)
  if (!player) throw new Error("Player is not in the group")
  const { answer, queuePosition, teamId } = player
  return { answer, queuePosition, teamId }
}
