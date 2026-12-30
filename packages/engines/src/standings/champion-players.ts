import type { Participation } from "./types.ts"

export interface ChampionPlayersInput {
  /** More than one when there are co-champions. */
  readonly championIds: readonly string[]
  /** Only those of finished matches. */
  readonly participations: readonly Pick<Participation, "playerId" | "teamId">[]
}

/** The ids of everyone who played for a champion, in alphabetical order. */
export function championPlayers({
  championIds,
  participations,
}: ChampionPlayersInput): string[] {
  const playerIds = participations
    .filter(({ teamId }) => championIds.includes(teamId))
    .map(({ playerId }) => playerId)
  return [...new Set(playerIds)].sort()
}
