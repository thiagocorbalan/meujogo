import { useId, type FormEvent, type RefObject } from "react"
import { VEST_PALETTE } from "@meujogo/shared"
import { AddressField } from "@meujogo/ui/components/mj/address-field"
import { TextField } from "@meujogo/ui/components/mj/text-field"
import { VestSetEditor } from "@meujogo/ui/components/mj/vest-set-editor"
import { Field, FieldDescription, FieldLabel } from "@meujogo/ui/components/ui/field"
import { Switch } from "@meujogo/ui/components/ui/switch"
import { checkVests, vestErrorsOf, type CourtEdits, type CourtErrors, type CourtFields } from "./court-draft"

type CourtFormProps = {
  id: string
  ref: RefObject<HTMLFormElement | null>
  fields: CourtFields
  errors: CourtErrors
  onEdit: (edits: CourtEdits) => void
  /** Missing on an archived court, which cannot be the default. */
  defaultSwitch?: { isOn: boolean; lockedText: string | null; onChange: (isOn: boolean) => void }
  isSaving: boolean
  onSubmit: (event: FormEvent) => void
}

export function CourtForm({ id, ref, fields, errors, onEdit, defaultSwitch, isSaving, onSubmit }: CourtFormProps) {
  const switchId = useId()

  return (
    // The margins keep the field that takes the focus clear of the header and of the action bar.
    <form ref={ref} id={id} noValidate onSubmit={onSubmit} className="flex flex-col gap-6 **:scroll-my-24">
      <div className="flex flex-col gap-5 rounded-xl bg-surface p-4">
        <TextField
          label="Nome"
          aria-required="true"
          value={fields.name}
          onChange={(name) => onEdit({ name })}
          error={errors.name}
          readOnly={isSaving}
        />
        <AddressField
          address={fields.address}
          mapsUrl={fields.mapsUrl}
          onChange={onEdit}
          errors={errors}
          readOnly={isSaving}
        />
        {defaultSwitch ? (
          <Field orientation="horizontal" className="flex-wrap border-t border-line pt-3">
            <FieldLabel htmlFor={switchId} className="min-h-11 items-center">
              Quadra padrão
            </FieldLabel>
            <Switch
              id={switchId}
              checked={defaultSwitch.isOn}
              onCheckedChange={defaultSwitch.onChange}
              disabled={isSaving || defaultSwitch.lockedText !== null}
              className="after:-inset-y-2.5"
              aria-describedby={defaultSwitch.lockedText ? `${switchId}-help` : undefined}
            />
            {defaultSwitch.lockedText ? (
              <FieldDescription id={`${switchId}-help`} className="basis-full">
                {defaultSwitch.lockedText}
              </FieldDescription>
            ) : null}
          </Field>
        ) : null}
      </div>
      <VestSetEditor
        label="Coletes"
        palette={VEST_PALETTE}
        value={fields.vestSet}
        onChange={(vestSet) => onEdit({ vestSet })}
        validate={checkVests}
        errors={vestErrorsOf(errors)}
        disabled={isSaving}
      />
    </form>
  )
}
