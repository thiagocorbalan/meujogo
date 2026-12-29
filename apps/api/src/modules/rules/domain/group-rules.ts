export interface GroupRules {
  readonly contentMd: string
  readonly version: number
  readonly updatedAt: Date
}

export function hasUnseenVersion(
  rules: GroupRules | null,
  seenVersion: number | null
): boolean {
  return rules !== null && rules.version > (seenVersion ?? 0)
}
