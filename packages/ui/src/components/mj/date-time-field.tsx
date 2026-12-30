import * as React from "react"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { Field, FieldLabel } from "@meujogo/ui/components/ui/field"
import { Input } from "@meujogo/ui/components/ui/input"
import { iconPath } from "@meujogo/ui/icons"
import { cn } from "@meujogo/ui/lib/utils"

/** Como o navegador escreve: `2026-11-10` e `20:30`, ou vazio enquanto falta uma parte. */
type DateTimeValue = { date: string; time: string }

type DateTimeFieldProps = DateTimeValue & {
  onChange: (change: Partial<DateTimeValue>) => void
  errors?: Partial<Record<keyof DateTimeValue, string>>
  disabled?: boolean
  readOnly?: boolean
}

/** Dia e hora lado a lado, nos controles do navegador, com os erros embaixo dos dois. */
function DateTimeField({ date, time, onChange, errors = {}, disabled, readOnly }: DateTimeFieldProps) {
  const id = React.useId()
  const errorIds = { date: `${id}-date-error`, time: `${id}-time-error` }

  return (
    <div data-slot="date-time-field" className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-3">
        <NativeField
          label="Dia"
          type="date"
          icon={iconPath("season")}
          // Without it, Chrome takes years of six digits.
          max="9999-12-31"
          value={date}
          onChange={(event) => onChange({ date: event.target.value })}
          errorId={errors.date ? errorIds.date : undefined}
          disabled={disabled}
          readOnly={readOnly}
          fieldClassName="min-w-0 flex-[4_1_9.75rem]"
        />
        <NativeField
          label="Hora"
          type="time"
          icon={iconPath("clock")}
          value={time}
          onChange={(event) => onChange({ time: event.target.value })}
          errorId={errors.time ? errorIds.time : undefined}
          disabled={disabled}
          readOnly={readOnly}
          fieldClassName="min-w-0 flex-[3_1_8rem]"
        />
      </div>
      {errors.date ? <ErrorMessage id={errorIds.date}>{errors.date}</ErrorMessage> : null}
      {errors.time ? <ErrorMessage id={errorIds.time}>{errors.time}</ErrorMessage> : null}
    </div>
  )
}

type NativeFieldProps = React.ComponentProps<typeof Input> & {
  label: string
  errorId?: string
  fieldClassName: string
}

function NativeField({ label, errorId, fieldClassName, ...props }: NativeFieldProps) {
  const id = React.useId()
  return (
    <Field role={undefined} data-invalid={errorId ? true : undefined} className={cn("w-auto", fieldClassName)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        aria-invalid={errorId ? true : undefined}
        aria-describedby={errorId}
        // Chrome draws its own icon, which opens the picker: it goes, unseen, over the icon of the field.
        className="pr-2 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-y-0 [&::-webkit-calendar-picker-indicator]:left-0 [&::-webkit-calendar-picker-indicator]:m-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-12 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:p-0 [&::-webkit-calendar-picker-indicator]:opacity-0"
        {...props}
      />
    </Field>
  )
}

export { DateTimeField }
export type { DateTimeFieldProps, DateTimeValue }
