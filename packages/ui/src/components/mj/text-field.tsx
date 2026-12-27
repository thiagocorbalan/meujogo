import * as React from "react"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { Field, FieldLabel } from "@meujogo/ui/components/ui/field"
import { Input } from "@meujogo/ui/components/ui/input"
import { cn } from "@meujogo/ui/lib/utils"

type TextFieldProps = Omit<React.ComponentProps<typeof Input>, "onChange"> & {
  label: string
  error?: string
  /** Texto fixo antes do que se digita, dentro do campo. */
  leading?: string
  onChange: (value: string) => void
}

/** Campo de texto com o rótulo em cima e o erro ligado a ele. */
function TextField({ label, error, leading, onChange, className, ...props }: TextFieldProps) {
  const id = React.useId()
  const describedBy = [leading && `${id}-leading`, error && `${id}-error`].filter(Boolean).join(" ")
  const input = (
    <Input
      id={id}
      autoComplete="off"
      onChange={(event) => onChange(event.target.value)}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy || undefined}
      className={cn(leading && "flex-1 bg-transparent pl-0 focus-visible:ring-0 aria-invalid:ring-0", className)}
      {...props}
    />
  )
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {leading ? (
        <div className="flex items-center rounded-lg bg-surface-2 transition-shadow duration-150 has-focus-visible:ring-2 has-focus-visible:ring-ring has-aria-invalid:ring-2 has-aria-invalid:ring-destructive">
          <span id={`${id}-leading`} className="shrink-0 pl-4 text-base text-muted-foreground">
            {leading}
          </span>
          {input}
        </div>
      ) : (
        input
      )}
      {error ? <ErrorMessage id={`${id}-error`}>{error}</ErrorMessage> : null}
    </Field>
  )
}

export { TextField }
export type { TextFieldProps }
