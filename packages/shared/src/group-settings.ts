import { z } from "zod"
import {
  drawModeSchema,
  goalkeeperModeSchema,
  leftoverPolicySchema,
  rotationModeSchema,
} from "./groups.ts"

const OPTION_REQUIRED = "Escolha uma das opções."
const SWITCH_REQUIRED = "Escolha ligado ou desligado."
const CHANGE_REQUIRED = "Mude pelo menos um campo."
const DEFAULT_VENUE_INVALID = "Escolha uma das quadras ativas do grupo."

interface Range {
  readonly min: number
  readonly max: number
}

export const GROUP_SETTINGS_RANGES = {
  fieldPlayersPerTeam: { min: 3, max: 11 },
  maxTeams: { min: 2, max: 6 },
  sessionDurationMin: { min: 20, max: 300 },
  matchDurationMin: { min: 3, max: 60 },
  changeoverMin: { min: 0, max: 10 },
  eloKFactor: { min: 8, max: 64 },
} as const satisfies Record<string, Range>

const switchSchema = z.boolean(SWITCH_REQUIRED)

/** All that an admin can set, with every field required. */
export const editableGroupSettingsSchema = z.object({
  fieldPlayersPerTeam: within(GROUP_SETTINGS_RANGES.fieldPlayersPerTeam),
  maxTeams: within(GROUP_SETTINGS_RANGES.maxTeams),
  sessionDurationMin: within(GROUP_SETTINGS_RANGES.sessionDurationMin),
  matchDurationMin: within(GROUP_SETTINGS_RANGES.matchDurationMin),
  changeoverEnabled: switchSchema,
  changeoverMin: within(GROUP_SETTINGS_RANGES.changeoverMin),
  goalkeeperMode: z.enum(goalkeeperModeSchema.enum, OPTION_REQUIRED),
  rotationMode: z.enum(rotationModeSchema.enum, OPTION_REQUIRED),
  leftoverPolicy: z.enum(leftoverPolicySchema.enum, OPTION_REQUIRED),
  assistsEnabled: switchSchema,
  drawMode: z.enum(drawModeSchema.enum, OPTION_REQUIRED),
  eloKFactor: within(GROUP_SETTINGS_RANGES.eloKFactor),
  requiresApproval: switchSchema,
  defaultVenueId: z.uuid(DEFAULT_VENUE_INVALID).nullable(),
})

/** Only what changes: a field that does not come stays as it is saved. */
export const updateGroupSettingsRequestSchema = editableGroupSettingsSchema
  .partial()
  .refine(
    (changes) => Object.values(changes).some((value) => value !== undefined),
    CHANGE_REQUIRED
  )

export const groupSettingsSchema = editableGroupSettingsSchema.extend({
  initialElo: z.int(),
})

export type EditableGroupSettings = z.infer<typeof editableGroupSettingsSchema>
export type UpdateGroupSettingsRequest = z.infer<
  typeof updateGroupSettingsRequestSchema
>
export type GroupSettings = z.infer<typeof groupSettingsSchema>

function within({ min, max }: Range) {
  const message = `Use um número inteiro, entre ${String(min)} e ${String(max)}.`
  return z
    .int({ error: message, abort: true })
    .min(min, { error: message, abort: true })
    .max(max, message)
}
