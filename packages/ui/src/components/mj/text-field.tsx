import * as React from "react"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { Field, FieldLabel } from "@meujogo/ui/components/ui/field"
import { Input } from "@meujogo/ui/components/ui/input"

type TextFieldProps = Omit<React.ComponentProps<typeof Input>, "onChange"> & {
  label: string
  error?: string
  onChange: (value: string) => void
}

/** Campo de texto com o rótulo em cima e o erro ligado a ele. */
function TextField({ label, error, onChange, ...props }: TextFieldProps) {
  const id = React.useId()
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        {...props}
      />
      {error ? <ErrorMessage id={`${id}-error`}>{error}</ErrorMessage> : null}
    </Field>
  )
}

export { TextField }
export type { TextFieldProps }
