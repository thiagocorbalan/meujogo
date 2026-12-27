export interface GroupFlag {
  readonly key: string
  readonly enabledByDefault: boolean
  /** `null` when the group has no exception. */
  readonly override: boolean | null
}

export const GROUP_FLAG_READER = Symbol("GroupFlagReader")

export interface GroupFlagReader {
  /** Every registered flag, in order of key, as the group has it. */
  listFor(groupId: string): Promise<readonly GroupFlag[]>
}
