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
  /** `null` com o campo vazio ou com um texto que não é um inteiro. */
  value: number | null
  /** A cada mudança, com o número como foi digitado, mesmo fora da faixa; `null` se não for um inteiro. */
  onChange: (value: number | null) => void
  /** Ao sair do campo depois de digitar, e a cada passo dos botões e das setas. */
  onCommit?: (value: number | null) => void
  error?: string
  readOnly?: boolean
}

// Beyond 15 digits a number stops being exact.
const INTEGER_OR_EMPTY = /^\d{0,15}$/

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
  // Base UI would read "3.5" as 35 and drop a letter: the text stays here, and it holds no number.
  const [invalidText, setInvalidText] = React.useState<string | null>(null)
  if (invalidText !== null && value !== null) setInvalidText(null)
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
        onValueChange={(next, details) => {
          // Leaving the field, Base UI brings back the last number it could read.
          if (invalidText !== null && ["input-blur", "input-clear"].includes(details.reason)) details.cancel()
          else {
            setInvalidText(null)
            onChange(next)
          }
        }}
        onValueCommitted={(next, { reason }) => {
          const isLeaving = reason === "input-blur" || reason === "input-clear"
          if (invalidText === null || !isLeaving) onCommit?.(next)
        }}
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
            aria-roledescription={undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy || undefined}
            {...(invalidText !== null ? { value: invalidText } : null)}
            onChange={(event) => {
              const text = event.target.value
              if (INTEGER_OR_EMPTY.test(text)) {
                setInvalidText(null)
                return
              }
              event.preventBaseUIHandler()
              setInvalidText(text)
              onChange(null)
            }}
            onBlur={() => {
              if (invalidText !== null) onCommit?.(null)
            }}
            // Everything typed or pasted goes through the check above, and not through the one of Base UI.
            onKeyDown={(event) => {
              if (event.key.length === 1) event.preventBaseUIHandler()
            }}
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
