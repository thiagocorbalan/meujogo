import type { MatchFormat } from "@meujogo/shared"
import { ChoiceField } from "@meujogo/ui/components/mj/choice-field"
import { Panel } from "../forms/panel"
import type { SetupFormat as Format } from "./setup-draft"

const FORMATS: readonly { value: MatchFormat; label: string }[] = [
  { value: "short", label: "Partidas curtas" },
  { value: "single", label: "Uma partida só" },
]

type SetupFormatProps = {
  format: Format
  isBusy: boolean
  onChange: (format: MatchFormat) => void
}

/** Many short matches, or one that lasts the whole game. */
export function SetupFormat({ format, isBusy, onChange }: SetupFormatProps) {
  return (
    <Panel>
      <ChoiceField
        label="Formato"
        options={FORMATS}
        value={format.value}
        onChange={onChange}
        disabled={isBusy}
        description={describe(format)}
      />
    </Panel>
  )
}

function describe({ plannedMatches, durationMin }: Format): string {
  const duration = `de ${String(durationMin)} min`
  if (plannedMatches === null) return `Partidas ${duration}. O total aparece depois de salvar.`
  return `${String(plannedMatches)} ${plannedMatches === 1 ? "partida" : "partidas"} ${duration}.`
}
