/** The limit of an account that has none of its own. */
export const DEFAULT_MAX_GROUPS_OWNED = 1

export interface GroupOwnership {
  /** Suspended and closed groups do not count. */
  readonly ownedGroups: number
  readonly maxGroupsOwned: number
}

export function canOwnAnotherGroup({
  ownedGroups,
  maxGroupsOwned,
}: GroupOwnership): boolean {
  return ownedGroups < maxGroupsOwned
}
