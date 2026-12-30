import type { MatchTeam } from "@meujogo/shared"
import { PlayerPicker } from "@meujogo/ui/components/mj/player-picker"
import { pickerPlayer } from "../../players/picker-player"

type FieldPlayerPickerProps = {
  label: string
  teams: readonly Pick<MatchTeam, "name" | "colorHex" | "players">[]
  onChoose: (playerId: string) => void
}

/** Who is on the field, by team. */
export function FieldPlayerPicker({ label, teams, onChoose }: FieldPlayerPickerProps) {
  return (
    <PlayerPicker
      label={label}
      sections={teams.map(({ name, colorHex, players }) => ({
        title: name,
        vestHex: colorHex,
        players: players.map(pickerPlayer),
      }))}
      emptyMessage="Não tem ninguém em campo."
      onChoose={onChoose}
    />
  )
}
