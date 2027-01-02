import {
  attendanceStatusSchema,
  drawModeSchema,
  fieldSideSchema,
  gameSessionStatusSchema,
  goalkeeperModeSchema,
  groupPlanSchema,
  groupRoleSchema,
  leftoverPolicySchema,
  matchEventTypeSchema,
  matchFormatSchema,
  matchRoleSchema,
  matchStatusSchema,
  memberStatusSchema,
  playerFieldPositionSchema,
  playerPaceSchema,
  playerPositionSchema,
  playerSkillSchema,
  playerStatusSchema,
  playerTypeSchema,
  rotationModeSchema,
  seasonStatusSchema,
} from "@meujogo/shared"
import { pgEnum } from "drizzle-orm/pg-core"

export const groupRole = pgEnum("group_role", groupRoleSchema.enum)
export const memberStatus = pgEnum("member_status", memberStatusSchema.enum)
export const groupPlan = pgEnum("group_plan", groupPlanSchema.enum)
export const seasonStatus = pgEnum("season_status", seasonStatusSchema.enum)
export const gameSessionStatus = pgEnum(
  "game_session_status",
  gameSessionStatusSchema.enum
)
export const matchFormat = pgEnum("match_format", matchFormatSchema.enum)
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
export const fieldSide = pgEnum("field_side", fieldSideSchema.enum)
export const attendanceStatus = pgEnum(
  "attendance_status",
  attendanceStatusSchema.enum
)
export const matchStatus = pgEnum("match_status", matchStatusSchema.enum)
export const matchRole = pgEnum("match_role", matchRoleSchema.enum)
export const matchEventType = pgEnum(
  "match_event_type",
  matchEventTypeSchema.enum
)
export const playerPosition = pgEnum(
  "player_position",
  playerPositionSchema.enum
)
export const playerType = pgEnum("player_type", playerTypeSchema.enum)
export const playerStatus = pgEnum("player_status", playerStatusSchema.enum)
export const playerSkill = pgEnum("player_skill", playerSkillSchema.enum)
export const playerFieldPosition = pgEnum(
  "player_field_position",
  playerFieldPositionSchema.enum
)
export const playerPace = pgEnum("player_pace", playerPaceSchema.enum)
