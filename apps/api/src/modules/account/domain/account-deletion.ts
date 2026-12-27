/** The name that takes the place of the person's in the history. */
export const REMOVED_PLAYER_NAME = "Jogador removido"

export interface GroupRef {
  readonly id: string
  readonly slug: string
  readonly name: string
}

export interface OwnedGroup extends GroupRef {
  readonly isSuspended: boolean
  readonly otherActiveMembers: number
}

export interface DeletionSubject {
  /** The superadmin, and who once was and signs lines of the admin log. */
  readonly isProtected: boolean
  readonly ownedGroups: readonly OwnedGroup[]
}

export type AccountDeletion =
  | { readonly outcome: "protected" }
  | { readonly outcome: "must_transfer"; readonly groups: GroupRef[] }
  | { readonly outcome: "closes_groups"; readonly groups: GroupRef[] }
  | { readonly outcome: "free" }

/** What the person saw before confirming. */
export interface ConfirmedDeletion {
  readonly accountId: string
  readonly closingGroupIds: readonly string[]
}

/** A suspended group cannot be passed on, so it stays as it is, without an owner. */
export function decideDeletion({
  isProtected,
  ownedGroups,
}: DeletionSubject): AccountDeletion {
  if (isProtected) return { outcome: "protected" }
  const running = ownedGroups.filter(({ isSuspended }) => !isSuspended)
  const shared = running.filter(
    ({ otherActiveMembers }) => otherActiveMembers > 0
  )
  if (shared.length > 0) {
    return { outcome: "must_transfer", groups: shared.map(toRef) }
  }
  if (running.length > 0) {
    return { outcome: "closes_groups", groups: running.map(toRef) }
  }
  return { outcome: "free" }
}

export function closingGroupIdsOf(deletion: AccountDeletion): string[] {
  return deletion.outcome === "closes_groups"
    ? deletion.groups.map(({ id }) => id)
    : []
}

export function closesOnly(
  deletion: AccountDeletion,
  { closingGroupIds }: ConfirmedDeletion
): boolean {
  const confirmed = new Set(closingGroupIds)
  const closing = closingGroupIdsOf(deletion)
  return (
    closing.length === confirmed.size &&
    closing.every((id) => confirmed.has(id))
  )
}

function toRef({ id, slug, name }: OwnedGroup): GroupRef {
  return { id, slug, name }
}
