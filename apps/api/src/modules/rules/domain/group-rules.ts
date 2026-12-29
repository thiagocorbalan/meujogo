export interface GroupRules {
  readonly contentMd: string
  readonly version: number
  readonly updatedAt: Date
}

/** Cleared rules keep their row, with an empty text, so that the version never goes back. */
export function writtenRules<Rules extends GroupRules>(
  stored: Rules | null | undefined
): Rules | null {
  return stored?.contentMd ? stored : null
}

export function hasUnseenVersion(
  rules: GroupRules | null,
  seenVersion: number | null
): boolean {
  return rules !== null && rules.version > (seenVersion ?? 0)
}
