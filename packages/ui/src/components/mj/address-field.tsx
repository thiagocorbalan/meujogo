import * as React from "react"
import { iconPath } from "@meujogo/ui/icons"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { Field, FieldLabel } from "@meujogo/ui/components/ui/field"
import { Input } from "@meujogo/ui/components/ui/input"

type AddressValue = { address: string; mapsUrl: string }

type AddressFieldProps = AddressValue & {
  onChange: (change: Partial<AddressValue>) => void
  errors?: Partial<Record<keyof AddressValue, string>>
  readOnly?: boolean
}

/** Endereço em texto e link do mapa colado, sem busca nem pino. */
function AddressField({ address, mapsUrl, onChange, errors = {}, readOnly }: AddressFieldProps) {
  return (
    <>
      <TextField
        label="Endereço"
        icon={iconPath("location-outline")}
        value={address}
        onChange={(value) => onChange({ address: value })}
        error={errors.address}
        readOnly={readOnly}
      />
      <TextField
        label="Link do mapa"
        icon={iconPath("link")}
        // A phone offers the keyboard with "/" and ".com", and the browser adds no check of its own.
        inputMode="url"
        autoCapitalize="none"
        spellCheck={false}
        value={mapsUrl}
        onChange={(value) => onChange({ mapsUrl: value })}
        error={errors.mapsUrl}
        readOnly={readOnly}
      />
    </>
  )
}

type TextFieldProps = Omit<React.ComponentProps<typeof Input>, "onChange"> & {
  label: string
  error?: string
  onChange: (value: string) => void
}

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

export { AddressField, TextField }
export type { AddressFieldProps, AddressValue, TextFieldProps }
