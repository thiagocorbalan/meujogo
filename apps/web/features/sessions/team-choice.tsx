import { useId } from "react"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { Field, FieldTitle } from "@meujogo/ui/components/ui/field"
import { ToggleGroup, ToggleGroupItem } from "@meujogo/ui/components/ui/toggle-group"

type TeamChoiceProps = {
  label: string
  teams: readonly { id: string; name: string }[]
  value: string | null
  error?: string
  isBusy: boolean
  /** `null` when a tap gives up the chosen team. */
  onChange: (teamId: string | null) => void
}

/** One of a few teams. */
export function TeamChoice({ label, teams, value, error, isBusy, onChange }: TeamChoiceProps) {
  const labelId = useId()
  const errorId = useId()
  return (
    <Field role={undefined} data-invalid={error ? true : undefined}>
      <FieldTitle id={labelId}>{label}</FieldTitle>
      <ToggleGroup
        aria-labelledby={labelId}
        value={value ? [value] : []}
        onValueChange={([teamId]: string[]) => {
          if (!isBusy) onChange(teamId ?? null)
        }}
        className="w-full flex-wrap"
      >
        {teams.map(({ id, name }) => (
          <ToggleGroupItem
            key={id}
            value={id}
            aria-disabled={isBusy || undefined}
            aria-describedby={error ? errorId : undefined}
            className="h-auto min-h-10 max-w-full shrink py-2 whitespace-normal wrap-anywhere aria-disabled:opacity-45"
          >
            {name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {error ? <ErrorMessage id={errorId}>{error}</ErrorMessage> : null}
    </Field>
  )
}
