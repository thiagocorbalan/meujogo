export const FEATURE_FLAGS = Symbol("FeatureFlags")

/** `Key` is the `FeatureFlagKey` of the contract, which the kernel cannot import. */
export interface FeatureFlags<Key extends string> {
  /** A flag that is not registered is off. */
  isEnabled(key: Key, groupId: string): Promise<boolean>
  /** Every registered flag that is on for the group, in order of key. */
  listEnabled(groupId: string): Promise<string[]>
}
