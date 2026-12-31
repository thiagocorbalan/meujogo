import { originOf, type FieldTeams, type PlayerOrigin, type Squad } from "@meujogo/engines"
import type { AttendancePlayer, SessionTeam } from "@meujogo/shared"
import type { PickerPlayer, PickerSection } from "@meujogo/ui/components/mj/player-picker"
import { pickerPlayer } from "../players/picker-player"

export type TeamOfNight = Pick<SessionTeam, "id" | "name" | "colorHex">

type Outside = {
  squad: Squad
  /** The same people of the squad, as they are shown. */
  players: readonly AttendancePlayer[]
  teams: readonly TeamOfNight[]
  /** The match that is played. `null` between two of them. */
  field: FieldTeams | null
}

type ByOrigin = Readonly<Record<PlayerOrigin["from"], readonly AttendancePlayer[]>>

/** Who can come in, by where they are. Who is on the field is up to who calls. */
export function byOrigin({ squad, players, field }: Outside): ByOrigin {
  const found: Record<PlayerOrigin["from"], AttendancePlayer[]> = {
    queue: [],
    team: [],
    team_on_field: [],
    group: [],
    goalkeepers: [],
  }
  for (const player of players) {
    const origin = originOf(squad, player.id, field)
    if (origin) found[origin.from].push(player)
  }
  found.queue.sort((one, other) => (one.queuePosition ?? Infinity) - (other.queuePosition ?? Infinity))
  return found
}

/** For the line. The goalkeepers stay in the list only with where to take them from. */
export function enteringSections(outside: Outside, isOut: (player: AttendancePlayer) => boolean): PickerSection[] {
  const { queue, team, group, goalkeepers } = byOrigin({ ...outside, players: outside.players.filter(isOut) })
  return [
    { title: "Na fila", players: queue.map(pickerPlayer) },
    waitingSection(team, outside.teams),
    { title: "Do grupo", players: group.map(pickerPlayer) },
    {
      title: "Goleiros",
      players: goalkeepers.map((player) => ({
        ...pickerPlayer(player),
        meta: "Para pôr no gol, use Trocar goleiro",
        disabled: true,
      })),
    },
  ]
}

export function waitingSection(players: readonly AttendancePlayer[], teams: readonly TeamOfNight[]): PickerSection {
  const ofTeam = (player: AttendancePlayer): PickerPlayer => ({
    ...pickerPlayer(player),
    meta: teams.find(({ id }) => id === player.teamId)?.name,
  })
  return { title: "Times esperando", players: players.map(ofTeam) }
}

export function isAmong(sections: readonly PickerSection[], playerId: string): boolean {
  return sections.some(({ players }) => players.some(({ id }) => id === playerId))
}

export function nameAmong(sections: readonly PickerSection[], playerId: string): string {
  return sections.flatMap(({ players }) => players).find(({ id }) => id === playerId)?.name ?? "Jogador"
}
