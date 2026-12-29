import {
  editableGroupSettingsSchema,
  GROUP_SETTINGS_RANGES,
  updateGroupSettingsRequestSchema,
  type EditableGroupSettings,
  type GroupSettings,
  type UpdateGroupSettingsRequest,
} from "@meujogo/shared"

export type NumberSetting = keyof typeof GROUP_SETTINGS_RANGES

/** A number is `null` while its field is empty. */
export type SettingsFields = Omit<EditableGroupSettings, NumberSetting> & Record<NumberSetting, number | null>

/** Only what the person touched: the other fields follow the settings, even when they change behind the form. */
export type SettingsEdits = Partial<SettingsFields>

export type SettingsErrors = Record<string, string>

type Parsed =
  | { request: UpdateGroupSettingsRequest; errors: null }
  | { request: null; errors: SettingsErrors }

export function applyEdit(edits: SettingsEdits, change: SettingsEdits): SettingsEdits {
  const next = { ...edits, ...change }
  // The field goes away with the switch, and nobody could fix an error in it.
  const isHiddenError =
    change.changeoverEnabled === false && next.changeoverMin !== undefined && rangeError("changeoverMin", next.changeoverMin)
  if (isHiddenError) delete next.changeoverMin
  return next
}

/** The edits that do not leave the field as it is saved. */
export function realEdits(settings: GroupSettings, edits: SettingsEdits): SettingsEdits {
  return Object.fromEntries(
    Object.entries(edits).filter(([field, value]) => value !== settings[field as keyof SettingsEdits])
  )
}

export function parseChanges(changes: SettingsEdits): Parsed {
  const result = updateGroupSettingsRequestSchema.safeParse(changes)
  if (result.success) return { request: result.data, errors: null }
  const errors: SettingsErrors = {}
  for (const { path, message } of result.error.issues) errors[path.join(".")] ??= message
  return { request: null, errors }
}

export function rangeError(field: NumberSetting, value: number | null): string | null {
  const result = editableGroupSettingsSchema.shape[field].safeParse(value)
  return result.success ? null : (result.error.issues[0]?.message ?? null)
}
