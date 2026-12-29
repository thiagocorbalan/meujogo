import type { GroupRules } from "@meujogo/shared"
import { SLUG } from "../players/test-support"

export const RULES_PATH = `/groups/${SLUG}/rules`

export function rulesOf(contentMd: string, { version = 3, isNew = false } = {}): GroupRules {
  return { rules: { contentMd, version, updatedAt: "2026-10-28T15:00:00Z" }, hasUnseenVersion: isNew }
}

export const NO_RULES: GroupRules = { rules: null, hasUnseenVersion: false }
