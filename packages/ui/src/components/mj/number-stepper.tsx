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

// Beyond 15 digits a number stops being exact.
const INTEGER_OR_EMPTY = /^\d{0,15}$/

/** Stopped before it goes in, a refused text leaves the caret, the selection and the undo as they were. */
function stopOtherText(input: HTMLInputElement) {
  function check(event: InputEvent) {
    if (event.data !== null && !/^\s*\d+\s*$/.test(event.data)) event.preventDefault()
  }
  input.addEventListener("beforeinput", check)
  return () => input.removeEventListener("beforeinput", check)
}

/**
 * Número inteiro com "−" e "+", que só recebe algarismos. A faixa limita os passos; o número digitado fora dela
 * não é corrigido.
 */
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
            ref={stopOtherText}
            inputMode="numeric"
            aria-roledescription={undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy || undefined}
            // The text of a composition cannot be stopped before it goes in: refused here, React puts back the
            // one from before.
            onChange={(event) => {
              const text = event.currentTarget.value.trim()
              if (INTEGER_OR_EMPTY.test(text)) event.currentTarget.value = text
              else event.preventBaseUIHandler()
            }}
            // Base UI would paste "3.5" as 35.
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
