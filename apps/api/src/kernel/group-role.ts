export const GROUP_ROLES = ["player", "moderator", "admin", "owner"] as const

export type GroupRole = (typeof GROUP_ROLES)[number]

export function hasMinimumRole(role: GroupRole, minimum: GroupRole): boolean {
  return GROUP_ROLES.indexOf(role) >= GROUP_ROLES.indexOf(minimum)
}
