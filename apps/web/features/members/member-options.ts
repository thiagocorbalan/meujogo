import type { AssignableRole, GroupRole, Member } from "@meujogo/shared"

export type MemberOptions =
  | { kind: "manage"; roles: readonly AssignableRole[]; canUnlink: boolean }
  | { kind: "transfer"; candidates: readonly Member[] }

/** What the sheet of a member offers, or `null` when there is nothing to do. The API decides who can write. */
export function optionsFor(viewer: GroupRole, member: Member, members: readonly Member[]): MemberOptions | null {
  if (viewer !== "owner" && viewer !== "admin") return null
  if (member.role === "owner") {
    const candidates = members.filter(({ role }) => role !== "owner")
    return viewer === "owner" && candidates.length > 0 ? { kind: "transfer", candidates } : null
  }
  if (viewer === "admin" && member.role === "admin") return null
  return {
    kind: "manage",
    roles: viewer === "owner" ? ["admin", "moderator", "player"] : ["moderator", "player"],
    canUnlink: member.player !== null,
  }
}
