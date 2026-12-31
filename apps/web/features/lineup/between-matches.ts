import {
  goalkeeperFallbacks,
  originOf,
  type FieldTeams,
  type GoalkeeperAssignment,
  type SessionPlayer,
  type Squad,
} from "@meujogo/engines"
import type { AttendancePlayer, NextMatch } from "@meujogo/shared"
import type { PickerSection } from "@meujogo/ui/components/mj/player-picker"
import { pickerPlayer } from "../players/picker-player"
import { goalKeyOf } from "../sessions/setup-draft"
import type { GoalOption } from "./goalkeeper-steps"
import { byOrigin, waitingSection, type TeamOfNight } from "./who-comes-in"

export type Goals = NonNullable<NextMatch["goals"]>

type NextNight = {
  /** The two teams about to play. */
  pair: FieldTeams
  goals: Goals
  squad: Squad
  players: readonly AttendancePlayer[]
  teams: readonly TeamOfNight[]
}

/** Who can go to that goal, with or without somebody in it now. */
export function nextGoalSections(night: NextNight, goal: GoalOption): PickerSection[] {
  const { goals, teams, players } = night
  const { guests, fieldPlayers } = candidatesOf(night, goal)
  const among = (ids: readonly string[]) => players.filter(({ id }) => ids.includes(id) && id !== goal.keeper?.id)
  return [
    { title: "Goleiros", players: goals.availableGoalkeepers.map(pickerPlayer) },
    waitingSection(among(guests), teams),
    { title: "Linha", players: among(fieldPlayers).map(pickerPlayer) },
  ]
}

/** `null` for who does not leave the line. */
export function nextLineSections(night: NextNight, goal: GoalOption, inPlayerId: string): PickerSection[] | null {
  const { fieldPlayers, replacements } = candidatesOf(night, goal)
  if (!fieldPlayers.includes(inPlayerId)) return null
  const { queue, team } = byOrigin({
    ...night,
    field: null,
    players: night.players.filter(({ id }) => replacements.includes(id)),
  })
  return [{ title: "Na fila", players: queue.map(pickerPlayer) }, waitingSection(team, night.teams)]
}

function candidatesOf({ pair, goals, squad, players }: NextNight, { slot }: GoalOption) {
  const assignments = goals.goalkeepers
    .filter((goalkeeper) => goalKeyOf(goalkeeper.slot) !== goalKeyOf(slot))
    .map(
      ({ player, replacement, ...goalkeeper }): GoalkeeperAssignment => ({
        ...goalkeeper,
        playerId: player.id,
        replacementId: replacement?.id,
      })
    )
  const situations = players.map(({ id }) => situationOf(id, squad, pair))
  return goalkeeperFallbacks({ slot, match: pair, players: situations, assignments })
}

function situationOf(id: string, squad: Squad, { teamAId, teamBId }: FieldTeams): SessionPlayer {
  const origin = originOf(squad, id, null)
  switch (origin?.from) {
    case "team": {
      const { teamId } = origin
      return teamId === teamAId || teamId === teamBId
        ? { id, situation: "on_field", teamId }
        : { id, situation: "waiting_team" }
    }
    case "goalkeepers":
      return { id, situation: "available_goalkeeper" }
    case "queue":
      return { id, situation: "queue" }
    default:
      return { id, situation: "unavailable" }
  }
}
