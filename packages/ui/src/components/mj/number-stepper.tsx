import * as React from "react"
import { NumberField } from "@base-ui/react/number-field"
import { Icon } from "@meujogo/ui/components/icon"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { Button } from "@meujogo/ui/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@meujogo/ui/components/ui/field"
import { fieldBase } from "@meujogo/ui/components/ui/input"
import { iconPath } from "@meujogo/ui/icons"
import { cn } from "@meujogo/ui/lib/utils"

type NumberStepperProps = {
  label: string
  description?: string
  min: number
  max: number
  /** `null` com o campo vazio. */
  value: number | null
  /** A cada mudança, com o número como foi digitado, mesmo fora da faixa. */
  onChange: (value: number | null) => void
  /** Ao sair do campo depois de digitar, e a cada passo dos botões e das setas. */
  onCommit?: (value: number | null) => void
  error?: string
  readOnly?: boolean
}

/** Número inteiro com "−" e "+" e digitação livre. A faixa limita os passos; o que foi digitado não é corrigido. */
function NumberStepper({
  label,
  description,
  min,
  max,
  value,
  onChange,
  onCommit,
  error,
  readOnly,
}: NumberStepperProps) {
  const id = React.useId()
  const describedBy = [description && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ")

  return (
    <Field data-slot="number-stepper" role={undefined} data-invalid={error ? true : undefined}>
      <NumberField.Root
        id={id}
        min={min}
        max={max}
        allowOutOfRange
        locale="pt-BR"
        format={{ useGrouping: false }}
        value={value}
        onValueChange={(next) => onChange(next)}
        onValueCommitted={(next) => onCommit?.(next)}
        readOnly={readOnly}
        className="flex items-center gap-3"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          {description ? <FieldDescription id={`${id}-help`}>{description}</FieldDescription> : null}
        </div>
        <NumberField.Group className="flex shrink-0 items-center gap-1.5">
          <NumberField.Decrement
            render={<Button variant="secondary" size="icon" />}
            aria-label={`Diminuir ${label}`}
            disabled={readOnly}
          >
            <Icon path={iconPath("minus")} />
          </NumberField.Decrement>
          <NumberField.Input
            maxLength={6}
            aria-roledescription={undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy || undefined}
            // Base UI also takes signs and decimals, which would leave a text that is not the value.
            onChange={(event) => {
              if (/\D/.test(event.target.value)) event.preventBaseUIHandler()
            }}
            // The browser then pastes on its own and the text goes through the check above.
            onPaste={(event) => event.preventBaseUIHandler()}
            className={cn(fieldBase, "h-11 w-16 px-1 text-center font-num text-[28px] font-bold aria-invalid:focus-visible:ring-ring")}
          />
          <NumberField.Increment
            render={<Button variant="secondary" size="icon" />}
            aria-label={`Aumentar ${label}`}
            disabled={readOnly}
          >
            <Icon path={iconPath("add")} />
          </NumberField.Increment>
        </NumberField.Group>
      </NumberField.Root>
      {error ? <ErrorMessage id={`${id}-error`}>{error}</ErrorMessage> : null}
    </Field>
  )
}

export { NumberStepper }
export type { NumberStepperProps }
