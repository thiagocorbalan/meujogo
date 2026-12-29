import type { GroupRole } from "../../../../kernel/group-role.js"
import type { GroupIdentityChanges } from "../../domain/group-identity.js"
import type { GroupSummary } from "../../domain/group.js"

export const GROUP_IDENTITY_REPOSITORY = Symbol("GroupIdentityRepository")

export interface EditorRef {
  readonly groupId: string
  readonly memberId: string
}

/** The identity of one group, while nobody else can change it or the role of who edits. */
export interface LockedGroupIdentity {
  /** `null` when the editor is no longer in the group. */
  readonly editorRole: GroupRole | null
  readonly slug: string
  /**
   * Keeps the previous slug reserved for the group.
   * `false` means that another group uses the slug or has already used it.
   */
  takeSlug(slug: string): Promise<boolean>
  countOldSlugs(): Promise<number>
  save(
    changes: Omit<GroupIdentityChanges, "slug">
  ): Promise<Omit<GroupSummary, "role">>
  /** `null` leaves the group without an emblem. */
  replaceEmblem(
    emblemKey: string | null
  ): Promise<{ previousKey: string | null }>
}

export interface GroupIdentityRepository {
  /**
   * One edition at a time in each group, saved whole or not at all.
   * Throws `IdentityBusyError` when the turn takes too long to come.
   */
  edit<Result>(
    editor: EditorRef,
    work: (identity: LockedGroupIdentity) => Promise<Result>
  ): Promise<Result>
}
