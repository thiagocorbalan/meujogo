import {
  teamDefendedBy,
  type FieldTeams,
  type Squad,
  type SquadPlayer,
} from "@meujogo/engines"
import type { SessionConfig } from "../domain/session.js"
import type { Roster, RosterPlayer } from "./ports/attendance-roster.js"
import type { Setup } from "./ports/setup-store.js"
import { sessionPlayersOf } from "./session-players.js"

type Rule = Pick<SessionConfig, "goalkeeperMode">

/** Everyone of the group, as the engine asks for them. */
export function squadOf(
  { players }: Pick<Roster, "players">,
  { goalkeeperMode }: Rule,
  reservedGoalkeeperIds: readonly string[]
): Squad {
  return {
    goalkeeperMode,
    reservedGoalkeeperIds,
    players: players.map((player) => ({
      playerId: player.id,
      status: statusOf(player),
      teamId: player.teamId,
      position: player.position,
    })),
  }
}

/** Of the teams that do not play `match`: they wait for the one of their team. */
export function reservedGoalkeepersOf(
  saved: Setup | null,
  { players }: Pick<Roster, "players">,
  config: Rule,
  match: FieldTeams
): string[] {
  const available = sessionPlayersOf(players, config, match)
    .filter(({ situation }) => situation === "available_goalkeeper")
    .map(({ id }) => id)
  return (saved?.goalkeepers ?? [])
    .filter(({ slot }) => teamDefendedBy(slot, match) === undefined)
    .map(({ playerId }) => playerId)
    .filter((playerId) => available.includes(playerId))
}

function statusOf({
  registration,
  answer,
}: RosterPlayer): SquadPlayer["status"] {
  switch (registration) {
    case "active":
      return answer
    case "injured":
      return "injured"
    case "inactive":
      return "declined"
  }
}
