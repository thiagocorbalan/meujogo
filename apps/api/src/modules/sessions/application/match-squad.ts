import {
  sessionPlayerOf,
  teamDefendedBy,
  type FieldTeams,
  type SessionPlayer,
  type Squad,
  type SquadPlayer,
} from "@meujogo/engines"
import type { SessionConfig } from "../domain/session.js"
import type { Roster, RosterPlayer } from "./ports/attendance-roster.js"
import type { Setup } from "./ports/setup-store.js"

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

/** Where each player of the group is before `match`, or without one. */
export function sessionPlayersOf(
  players: readonly RosterPlayer[],
  config: Rule,
  match: FieldTeams | null
): SessionPlayer[] {
  const squad = squadOf({ players }, config, [])
  const field = match && { teams: match }
  return players.map(({ id }) => sessionPlayerOf(id, squad, field))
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
    case "inactive":
      return registration
  }
}
