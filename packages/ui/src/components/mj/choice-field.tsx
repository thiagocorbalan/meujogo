import * as React from "react"
import { cn } from "cn"
import { Field, FieldDescription, FieldTitle } from "@meujogo/ui/components/ui/field"
import { ToggleGroup, ToggleGroupItem } from "@meujogo/ui/components/ui/toggle-group"

type ChoiceFieldProps<Value extends string> = {
  label: string
  /** De quem é a escolha, quando a tela repete o mesmo campo; entra só no nome acessível. */
  subject?: string
  options: readonly { value: Value; label: string }[]
  value: Value | undefined
  onChange: (value: Value) => void
  /** O toque na opção que já está marcada, que sem isto não faz nada. */
  onChooseAgain?: () => void
  disabled?: boolean
  /** O que a opção marcada quer dizer. */
  description?: string
  /** Em quantas colunas; sem isto, todas na mesma linha. */
  columns?: 2
}

/** Escolha de uma entre poucas opções curtas, em pílulas da mesma largura. */
function ChoiceField<Value extends string>({
  label,
  subject,
  options,
  value,
  onChange,
  onChooseAgain,
  disabled,
  description,
  columns,
}: ChoiceFieldProps<Value>) {
  const labelId = React.useId()
  const descriptionId = React.useId()
  return (
    <Field role={undefined} data-disabled={disabled || undefined}>
      <FieldTitle id={labelId}>{label}</FieldTitle>
      <ToggleGroup
        {...(subject ? { "aria-label": `${label}, ${subject}` } : { "aria-labelledby": labelId })}
        aria-describedby={description ? descriptionId : undefined}
        disabled={disabled}
        value={value ? [value] : []}
        onValueChange={(values: string[]) => {
          const chosen = options.find((option) => option.value === values[0])
          if (chosen) onChange(chosen.value)
          else onChooseAgain?.()
        }}
        className={cn("grid w-full", columns === 2 ? "grid-cols-2" : "auto-cols-fr grid-flow-col")}
      >
        {options.map((option) => (
          <ToggleGroupItem key={option.value} value={option.value} className="min-w-0 px-2">
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {description ? <FieldDescription id={descriptionId}>{description}</FieldDescription> : null}
    </Field>
  )
}

export { ChoiceField }
export type { ChoiceFieldProps }
