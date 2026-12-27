import * as React from "react"
import { FieldDescription, FieldLabel } from "@meujogo/ui/components/ui/field"
import { Switch } from "@meujogo/ui/components/ui/switch"

type SwitchFieldProps = {
  label: string
  description?: string
  isOn: boolean
  onChange: (isOn: boolean) => void
  disabled?: boolean
}

/** Liga e desliga com o rótulo e a explicação à esquerda. */
function SwitchField({ label, description, isOn, onChange, disabled }: SwitchFieldProps) {
  const id = React.useId()
  return (
    <div data-slot="switch-field" className="flex items-center gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {description ? <FieldDescription id={`${id}-help`}>{description}</FieldDescription> : null}
      </div>
      <Switch
        id={id}
        checked={isOn}
        onCheckedChange={onChange}
        disabled={disabled}
        aria-describedby={description ? `${id}-help` : undefined}
        className="after:-inset-y-2.5"
      />
    </div>
  )
}

export { SwitchField }
export type { SwitchFieldProps }
