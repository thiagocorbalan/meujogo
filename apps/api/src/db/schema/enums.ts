import {
  drawModeSchema,
  goalkeeperModeSchema,
  groupPlanSchema,
  groupRoleSchema,
  leftoverPolicySchema,
  memberStatusSchema,
  rotationModeSchema,
  seasonStatusSchema,
} from "@meujogo/shared"
import { pgEnum } from "drizzle-orm/pg-core"

export const groupRole = pgEnum("group_role", groupRoleSchema.enum)
export const memberStatus = pgEnum("member_status", memberStatusSchema.enum)
export const groupPlan = pgEnum("group_plan", groupPlanSchema.enum)
export const seasonStatus = pgEnum("season_status", seasonStatusSchema.enum)
export const goalkeeperMode = pgEnum(
  "goalkeeper_mode",
  goalkeeperModeSchema.enum
)
export const rotationMode = pgEnum("rotation_mode", rotationModeSchema.enum)
export const leftoverPolicy = pgEnum(
  "leftover_policy",
  leftoverPolicySchema.enum
)
export const drawMode = pgEnum("draw_mode", drawModeSchema.enum)
