import type { ReactNode } from "react"
import { VEST_PALETTE } from "@meujogo/shared"
import { AddressField } from "@meujogo/ui/components/mj/address-field"
import { TextField } from "@meujogo/ui/components/mj/text-field"
import { VestSetEditor } from "@meujogo/ui/components/mj/vest-set-editor"
import { Panel } from "../forms/panel"
import { checkVests, vestErrorsOf, type CourtEdits, type CourtErrors, type CourtFields } from "./court-draft"

type CourtInputsProps = {
  nameLabel: string
  fields: CourtFields
  errors: CourtErrors
  onEdit: (edits: CourtEdits) => void
  isLocked: boolean
  /** After the address, in the same block. */
  children?: ReactNode
}

/** What describes a court: its name, where it is and its vests. */
export function CourtInputs({ nameLabel, fields, errors, onEdit, isLocked, children }: CourtInputsProps) {
  return (
    <>
      <Panel>
        <TextField
          label={nameLabel}
          aria-required="true"
          value={fields.name}
          onChange={(name) => onEdit({ name })}
          error={errors.name}
          readOnly={isLocked}
        />
        <AddressField
          address={fields.address}
          mapsUrl={fields.mapsUrl}
          onChange={onEdit}
          errors={errors}
          readOnly={isLocked}
        />
        {children}
      </Panel>
      <VestSetEditor
        label="Coletes"
        palette={VEST_PALETTE}
        value={fields.vestSet}
        onChange={(vestSet) => onEdit({ vestSet })}
        validate={checkVests}
        errors={vestErrorsOf(errors)}
        disabled={isLocked}
      />
    </>
  )
}
