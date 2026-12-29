import { iconPath } from "@meujogo/ui/icons"
import { TextField } from "@meujogo/ui/components/mj/text-field"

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
        label="Link do mapa (opcional)"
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

export { AddressField }
export type { AddressFieldProps, AddressValue }
