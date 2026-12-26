import type { GroupRole } from "../../../kernel/group-role.js"
import type { GroupSettings } from "./group-settings.js"
import type { OpeningSeason } from "./opening-season.js"
import type { GroupPlan } from "./plan.js"

export interface NewGroup {
  readonly name: string
  readonly slug: string
  readonly ownerId: string
  readonly plan: GroupPlan
  readonly settings: GroupSettings
  readonly season: OpeningSeason
}

export interface GroupSummary {
  readonly id: string
  readonly slug: string
  readonly name: string
  readonly role: GroupRole
  readonly emblemUrl: string | null
  readonly accentColor: string | null
}

export interface GroupDetail extends GroupSummary {
  readonly season: {
    readonly id: string
    readonly name: string
    readonly startsOn: string
  }
}
