export interface NewFlag {
  readonly key: string
  readonly description: string
}

export interface FlagOverride {
  readonly group: { readonly id: string; readonly name: string }
  readonly enabled: boolean
  /** `null` when the account is gone. */
  readonly updatedBy: string | null
  readonly updatedAt: Date
}

export interface Flag extends NewFlag {
  readonly enabledByDefault: boolean
  readonly createdAt: Date
  readonly overrides: readonly FlagOverride[]
}
