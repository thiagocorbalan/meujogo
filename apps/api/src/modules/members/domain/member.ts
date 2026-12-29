import { GROUP_ROLES, type GroupRole } from "../../../kernel/group-role.js"

/** The owner only changes through the transfer. */
export type AssignableRole = Exclude<GroupRole, "owner">

/** What the rules need to know about someone in the group. */
export interface Membership {
  readonly id: string
  readonly userId: string
  readonly role: GroupRole
}

export interface LinkedPlayer {
  readonly id: string
  readonly name: string
  readonly nickname: string | null
  readonly avatarKey: string | null
}

export interface Member {
  readonly id: string
  /** `null` when the account has no name to show. */
  readonly name: string | null
  readonly role: GroupRole
  readonly player: LinkedPlayer | null
}

const byName = new Intl.Collator("pt-BR")

export function inListOrder(members: readonly Member[]): Member[] {
  return [...members].sort(
    (a, b) =>
      GROUP_ROLES.indexOf(b.role) - GROUP_ROLES.indexOf(a.role) ||
      compareNames(shownName(a), shownName(b)) ||
      byName.compare(a.id, b.id)
  )
}

function shownName({ name, player }: Member): string | null {
  return name ?? player?.name ?? null
}

function compareNames(a: string | null, b: string | null): number {
  if (a === null || b === null) return Number(a === null) - Number(b === null)
  return byName.compare(a, b)
}
