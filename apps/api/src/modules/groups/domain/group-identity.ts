/** Without a maximum, a group could reserve addresses without end. */
export const MAX_OLD_SLUGS = 50

export interface GroupIdentityChanges {
  readonly name?: string | undefined
  readonly slug?: string | undefined
  readonly accentColor?: string | undefined
}
