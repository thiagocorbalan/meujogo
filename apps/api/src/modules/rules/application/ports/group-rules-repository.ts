import type { GroupRole } from "../../../../kernel/group-role.js"
import type { GroupRules } from "../../domain/group-rules.js"

export const GROUP_RULES_REPOSITORY = Symbol("GroupRulesRepository")

export interface MemberRef {
  readonly groupId: string
  readonly memberId: string
}

export interface EditorRef extends MemberRef {
  readonly userId: string
}

export interface MemberGroupRules {
  /** `null` when the group has no rules, never written or cleared. */
  readonly rules: GroupRules | null
  readonly seenVersion: number | null
}

/** The rules of one group, while the role of who edits cannot change. */
export interface RulesInEdition {
  /** `null` when the editor is no longer in the group. */
  readonly editorRole: GroupRole | null
  /** Raises the version by one, already seen by the editor. */
  save(contentMd: string): Promise<GroupRules>
  /** Raises the version by one, without a text; changes nothing when there are no rules. */
  clear(): Promise<void>
}

export interface GroupRulesRepository {
  /** Throws `NotFoundError` when the member is no longer in the group. */
  find(member: MemberRef): Promise<MemberGroupRules>
  /**
   * Saved whole or not at all.
   * Throws `RulesBusyError` when the turn takes too long to come.
   */
  edit<Result>(
    editor: EditorRef,
    work: (rules: RulesInEdition) => Promise<Result>
  ): Promise<Result>
  /** Never goes back, nor past the current version. */
  markSeen(member: MemberRef, version: number): Promise<void>
}
