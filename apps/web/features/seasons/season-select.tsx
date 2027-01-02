import { useId } from "react"
import type { Season } from "@meujogo/shared"
import { Field, FieldLabel } from "@meujogo/ui/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@meujogo/ui/components/ui/select"
import { seasonTitle } from "../group-shell/season-title"

type SeasonSelectProps = {
  seasons: readonly Season[]
  chosen: Season
  onChoose: (season: Season) => void
}

export function SeasonSelect({ seasons, chosen, onChoose }: SeasonSelectProps) {
  const id = useId()
  return (
    <Field role={undefined}>
      <FieldLabel htmlFor={id}>Temporada</FieldLabel>
      <Select
        value={chosen.id}
        onValueChange={(picked) => {
          const season = seasons.find((one) => one.id === picked)
          if (season) onChoose(season)
        }}
      >
        <SelectTrigger id={id} className="w-full gap-3">
          <SelectValue>{seasonTitle(chosen.name)}</SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {seasons.map((season) => (
            <SelectItem key={season.id} value={season.id} className="min-h-11 *:shrink *:whitespace-normal">
              <span className="min-w-0 wrap-anywhere">{seasonTitle(season.name)}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}
