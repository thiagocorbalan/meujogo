export interface InvitedGroup {
  readonly id: string
  readonly slug: string
  readonly name: string
  readonly emblemKey: string | null
  readonly accentColor: string | null
  readonly suspendedAt: Date | null
  /** When the owner, alone in the group, deleted the account. */
  readonly closedAt: Date | null
}

/** The single place that decides whether a group still takes people in. */
export function isAvailable({
  suspendedAt,
  closedAt,
}: Pick<InvitedGroup, "suspendedAt" | "closedAt">): boolean {
  return suspendedAt === null && closedAt === null
}
