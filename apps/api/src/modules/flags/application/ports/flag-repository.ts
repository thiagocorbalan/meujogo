import type { Flag, FlagOverride, NewFlag } from "../../domain/flag.js"

export const FLAG_REPOSITORY = Symbol("FlagRepository")

/** Every write throws `FlagsBusyError` when its turn takes too long to come. */
export interface FlagRepository {
  /** In order of key, and the exceptions in order of group name. */
  list(): Promise<Flag[]>
  exists(key: string): Promise<boolean>
  /** Off, as every new flag. `null` means the key is already taken. */
  create(flag: NewFlag): Promise<Flag | null>
  /** `null` means there is no such flag. */
  changeDefault(
    key: string,
    enabledByDefault: boolean
  ): Promise<{ flag: Flag; previous: boolean } | null>
  /** Removes the exceptions too. `null` means there is no such flag. */
  remove(key: string): Promise<{ previous: boolean } | null>
  /** `null` means there is no such flag or no such group. */
  setOverride(
    change: OverrideChange
  ): Promise<{ override: FlagOverride; previous: boolean | null } | null>
  /** `null` means the group has no exception of this flag. */
  removeOverride(target: OverrideRef): Promise<{ previous: boolean } | null>
}

export interface OverrideRef {
  readonly key: string
  readonly groupId: string
}

export interface OverrideChange extends OverrideRef {
  readonly enabled: boolean
  /** The account that makes the change. */
  readonly updatedBy: string
}
