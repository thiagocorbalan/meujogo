import type { GroupRole } from "../../../kernel/group-role.js"
import type { OpeningSeason } from "../../../kernel/opening-season.js"
import type { GroupSettings } from "./group-settings.js"
import type { OpeningVenue } from "./opening-venue.js"
import type { OwnerPlayer } from "./owner-player.js"
import type { GroupPlan } from "./plan.js"

export interface NewGroup {
  /** Without it, the group gets a new one. */
  readonly id?: string
  readonly name: string
  readonly slug: string
  readonly ownerId: string
  readonly plan: GroupPlan
  readonly settings: GroupSettings
  readonly season: OpeningSeason
  readonly ownerPlayer: OwnerPlayer
  readonly venue: OpeningVenue
}

export interface GroupSummary {
  readonly id: string
  readonly slug: string
  readonly name: string
  readonly role: GroupRole
  readonly emblemKey: string | null
  readonly accentColor: string | null
}

export interface OwnedGroup {
  /** `null` when the account of the owner is gone. */
  readonly ownerId: string | null
  /** As the owner sees it. */
  readonly group: GroupSummary
}

export interface GroupDetail extends GroupSummary {
  readonly season: {
    readonly id: string
    readonly name: string
    readonly startsOn: string
  }
}

export interface GroupWithFlags extends GroupDetail {
  readonly enabledFlags: readonly string[]
}
