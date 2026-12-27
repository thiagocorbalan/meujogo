import type { GroupRules } from "../../domain/group-rules.js"

export const GROUP_RULES_REPOSITORY = Symbol("GroupRulesRepository")

export interface MemberRef {
  readonly groupId: string
  readonly memberId: string
}

export interface MemberGroupRules {
  readonly rules: GroupRules | null
  readonly seenVersion: number | null
}

export interface GroupRulesChange {
  readonly contentMd: string
  readonly userId: string
}

/** Reading and saving throw `NotFoundError` when the member is no longer in the group. */
export interface GroupRulesRepository {
  find(member: MemberRef): Promise<MemberGroupRules>
  /** Raises the version by one, already seen by the member who saves. */
  save(member: MemberRef, change: GroupRulesChange): Promise<GroupRules>
  /** Never goes back, nor past the current version. */
  markSeen(member: MemberRef, version: number): Promise<void>
}
