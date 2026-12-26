import { z } from "zod"

export const groupRoleSchema = z.enum(["owner", "admin", "moderator", "player"])
export const memberStatusSchema = z.enum(["active", "pending", "declined"])
export const groupPlanSchema = z.enum(["free"])
export const seasonStatusSchema = z.enum(["open", "closed"])
export const goalkeeperModeSchema = z.enum(["fixed", "per_team", "none"])
export const rotationModeSchema = z.enum(["two_in_a_row", "winner_stays"])
export const leftoverPolicySchema = z.enum([
  "rotate_loser",
  "substitution_only",
  "distribute",
])
export const drawModeSchema = z.enum(["random", "balanced"])

const GROUP_NAME_REQUIRED = "Dá um nome para o grupo."

const CONTROL_CHARACTERS = /\p{Cc}+/gu
// U+2800 is a blank Braille cell: Unicode counts it as a symbol, but nothing shows.
const VISIBLE_CHARACTER =
  /[^\p{White_Space}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u

export const createGroupRequestSchema = z.object({
  name: z
    .string(GROUP_NAME_REQUIRED)
    .overwrite((name) => name.replace(CONTROL_CHARACTERS, " "))
    .trim()
    .regex(VISIBLE_CHARACTER, GROUP_NAME_REQUIRED),
})

export const groupSummarySchema = z.object({
  id: z.uuid(),
  slug: z.string().min(1),
  name: z.string().min(1),
  role: groupRoleSchema,
  emblemUrl: z.url().nullable(),
  accentColor: z
    .string()
    .regex(/^#[0-9A-F]{6}$/)
    .nullable(),
})

export const groupListSchema = z.object({ groups: z.array(groupSummarySchema) })

export const groupDetailSchema = groupSummarySchema.extend({
  season: z.object({
    id: z.uuid(),
    name: z.string().min(1),
    startsOn: z.iso.date(),
  }),
})

export type GroupRole = z.infer<typeof groupRoleSchema>
export type MemberStatus = z.infer<typeof memberStatusSchema>
export type GroupPlan = z.infer<typeof groupPlanSchema>
export type SeasonStatus = z.infer<typeof seasonStatusSchema>
export type GoalkeeperMode = z.infer<typeof goalkeeperModeSchema>
export type RotationMode = z.infer<typeof rotationModeSchema>
export type LeftoverPolicy = z.infer<typeof leftoverPolicySchema>
export type DrawMode = z.infer<typeof drawModeSchema>
export type CreateGroupRequest = z.infer<typeof createGroupRequestSchema>
export type GroupSummary = z.infer<typeof groupSummarySchema>
export type GroupList = z.infer<typeof groupListSchema>
export type GroupDetail = z.infer<typeof groupDetailSchema>
