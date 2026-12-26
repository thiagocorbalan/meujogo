import type { GroupRole } from "@meujogo/shared"

export const ROLE_LABELS: Record<GroupRole, string> = {
  owner: "Dono",
  admin: "Admin",
  moderator: "Moderador",
  player: "Jogador",
}

/** Only chooses what to show: the API decides who can write. */
export function isAdminRole(role: GroupRole): boolean {
  return role === "owner" || role === "admin"
}
