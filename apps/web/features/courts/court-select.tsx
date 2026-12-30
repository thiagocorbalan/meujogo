import { useId, useState } from "react"
import type { Venue } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { Field, FieldLabel } from "@meujogo/ui/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@meujogo/ui/components/ui/select"
import { courtName } from "./court-names"

type CourtSelectProps = {
  label: string
  /** MDI path of the icon on the left. */
  icon?: string
  /** What can be chosen. */
  courts: readonly Venue[]
  value: string | null
  onChange: (id: string) => void
  error: string | undefined
  disabled?: boolean
  readOnly?: boolean
}

export function CourtSelect({ label, icon, courts, value, onChange, error, disabled, readOnly }: CourtSelectProps) {
  const id = useId()
  const chosen = courts.find((court) => court.id === value)
  // When the value leaves the options, Base UI chooses the one it was mounted with, as if the person had.
  // Mounted with none, it asks for `null`, which is ignored below.
  const [trigger, setTrigger] = useState<HTMLElement | null>(null)

  return (
    <Field role={undefined} data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        value={trigger ? value : null}
        onValueChange={(picked) => {
          if (picked !== null) onChange(picked)
        }}
        disabled={disabled}
        readOnly={readOnly}
      >
        <SelectTrigger
          ref={setTrigger}
          id={id}
          className="w-full gap-3"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        >
          {icon ? <Icon path={icon} /> : null}
          <SelectValue>{chosen ? courtName(chosen) : "Escolha a quadra"}</SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {courts.map((court) => (
            <SelectItem key={court.id} value={court.id} className="min-h-11 *:shrink *:whitespace-normal">
              <span className="min-w-0 wrap-anywhere">{courtName(court)}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {error ? <ErrorMessage id={`${id}-error`}>{error}</ErrorMessage> : null}
    </Field>
  )
}
