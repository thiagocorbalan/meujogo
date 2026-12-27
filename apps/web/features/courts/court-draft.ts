import {
  createVenueRequestSchema,
  DEFAULT_VEST_SET,
  updateVenueRequestSchema,
  type CreateVenueRequest,
  type UpdateVenueRequest,
  type Venue,
  type Vest as VestInput,
} from "@meujogo/shared"
import type { VestSetErrors } from "@meujogo/ui/components/mj/vest-set-editor"

export interface CourtFields {
  name: string
  address: string
  mapsUrl: string
  vestSet: readonly VestInput[]
}

/** Only what the person touched: the other fields follow the court, even when it changes behind the form. */
export type CourtEdits = Partial<CourtFields>

/** By the path in the body, as the API answers: `name`, `vestSet`, `vestSet.2.hex`. */
export type CourtErrors = Record<string, string>

type Parsed<Values> = { values: Values; errors: null } | { values: null; errors: CourtErrors }

export function fieldsOf(court: Venue | null): CourtFields {
  return {
    name: court?.name ?? "",
    address: court?.address ?? "",
    mapsUrl: court?.mapsUrl ?? "",
    vestSet: court?.vestSet ?? DEFAULT_VEST_SET,
  }
}

/** The edits that do not leave the field as it was. */
export function realEdits(court: Venue | null, edits: CourtEdits): CourtEdits {
  return differencesFrom(fieldsOf(court), edits)
}

export function parseNew(fields: CourtFields): Parsed<CreateVenueRequest> {
  return resultOf(createVenueRequestSchema.safeParse(fields))
}

export function changesTo(court: Venue, edits: CourtEdits): Parsed<UpdateVenueRequest> {
  const real = realEdits(court, edits)
  // The contract refuses a change with no field.
  if (Object.keys(real).length === 0) return { values: {}, errors: null }
  return resultOf(updateVenueRequestSchema.safeParse(real))
}

/** What is still missing for the court to be as requested. */
export function differencesFrom<Values extends object>(court: object, requested: Values): Partial<Values> {
  const current: Record<string, unknown> = { ...court }
  return Object.fromEntries(
    Object.entries(requested).filter(([field, value]) => comparable(value) !== comparable(current[field]))
  ) as Partial<Values>
}

export function checkVests(vestSet: readonly VestInput[]): VestSetErrors {
  const { errors } = resultOf(updateVenueRequestSchema.safeParse({ vestSet }))
  return vestErrorsOf(errors ?? {})
}

export function vestErrorsOf(errors: CourtErrors): VestSetErrors {
  const result: VestSetErrors = {}
  if (errors.vestSet) result.list = errors.vestSet
  for (const [path, text] of Object.entries(errors)) {
    const [field, position, part] = path.split(".")
    if (field !== "vestSet" || position === undefined) continue
    const index = Number(position)
    result.items ??= {}
    result.items[index] = { ...result.items[index], [part === "name" ? "name" : "hex"]: text }
  }
  return result
}

function comparable(value: unknown): string {
  return Array.isArray(value)
    ? JSON.stringify((value as VestInput[]).map(({ name, hex, isDefault }) => [name, hex, isDefault]))
    : JSON.stringify(value)
}

type SafeResult<Values> =
  | { success: true; data: Values }
  | { success: false; error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] } }

function resultOf<Values>(result: SafeResult<Values>): Parsed<Values> {
  if (result.success) return { values: result.data, errors: null }
  const errors: CourtErrors = {}
  for (const { path, message } of result.error.issues) errors[path.join(".")] ??= message
  return { values: null, errors }
}
