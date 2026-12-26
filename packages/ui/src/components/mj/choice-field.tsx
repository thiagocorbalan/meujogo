import * as React from "react"
import { Field, FieldTitle } from "@meujogo/ui/components/ui/field"
import { ToggleGroup, ToggleGroupItem } from "@meujogo/ui/components/ui/toggle-group"

type ChoiceFieldProps<Value extends string> = {
  label: string
  options: readonly { value: Value; label: string }[]
  value: Value | undefined
  onChange: (value: Value) => void
  /** Torna a escolha opcional: tocar de novo na opção marcada a desmarca. */
  onClear?: () => void
  disabled?: boolean
}

/** Escolha de uma entre poucas opções curtas, em pílulas da mesma largura. */
function ChoiceField<Value extends string>({ label, options, value, onChange, onClear, disabled }: ChoiceFieldProps<Value>) {
  const labelId = React.useId()
  return (
    <Field role={undefined} data-disabled={disabled || undefined}>
      <FieldTitle id={labelId}>{label}</FieldTitle>
      <ToggleGroup
        aria-labelledby={labelId}
        disabled={disabled}
        value={value ? [value] : []}
        onValueChange={(values: string[]) => {
          const chosen = options.find((option) => option.value === values[0])
          if (chosen) onChange(chosen.value)
          else onClear?.()
        }}
        className="grid w-full auto-cols-fr grid-flow-col"
      >
        {options.map((option) => (
          <ToggleGroupItem key={option.value} value={option.value} className="min-w-0 px-2">
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Field>
  )
}

export { ChoiceField }
export type { ChoiceFieldProps }
