export interface InvitedGroup {
  readonly id: string
  readonly slug: string
  readonly name: string
  readonly emblemKey: string | null
  readonly accentColor: string | null
  readonly suspendedAt: Date | null
}

/** The single place that decides whether a group still takes people in. */
export function isAvailable({
  suspendedAt,
}: Pick<InvitedGroup, "suspendedAt">): boolean {
  return suspendedAt === null
}
