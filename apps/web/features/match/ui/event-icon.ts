import type { MatchEvent } from "@meujogo/shared"
import { iconPath } from "@meujogo/ui/icons"

const ICONS = {
  goal: "goal",
  own_goal: "goal",
  missed_penalty: "penalty",
  substitution: "substitution",
  injury: "injured",
  goalkeeper_change: "goalkeeper",
} as const satisfies Record<MatchEvent["type"], Parameters<typeof iconPath>[0]>

export const eventIcon = ({ type }: Pick<MatchEvent, "type">) => iconPath(ICONS[type])
