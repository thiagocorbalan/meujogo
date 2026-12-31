import { openMatchOf, type MatchSummary } from "../domain/match.js"
import type { MatchReader } from "./ports/match-store.js"
import type { SessionRef } from "./session-ref.js"

/** Whoever plays the open match, with a team or not. The tiebreak may still go back to it. */
export async function listOnField(
  reader: MatchReader,
  { groupId, sessionId }: SessionRef,
  matches: readonly MatchSummary[]
): Promise<string[]> {
  const open = openMatchOf(matches)
  if (!open) return []
  const stays = await reader.listParticipations({
    ...{ groupId, sessionId, matchId: open.id },
  })
  return stays
    .filter(({ leftAtS }) => leftAtS === null)
    .map(({ playerId }) => playerId)
}
