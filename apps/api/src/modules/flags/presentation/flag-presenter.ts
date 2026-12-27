import {
  featureFlagListSchema,
  featureFlagOverrideSchema,
  featureFlagSchema,
  type FeatureFlag,
  type FeatureFlagList,
  type FeatureFlagOverride,
} from "@meujogo/shared"
import type { Flag, FlagOverride } from "../domain/flag.js"

export function presentFlags(flags: readonly Flag[]): FeatureFlagList {
  return featureFlagListSchema.parse({ flags: flags.map(presentFlag) })
}

export function presentFlag(flag: Flag): FeatureFlag {
  return featureFlagSchema.parse({
    ...flag,
    createdAt: flag.createdAt.toISOString(),
    overrides: flag.overrides.map(presentOverride),
  })
}

export function presentOverride(override: FlagOverride): FeatureFlagOverride {
  return featureFlagOverrideSchema.parse({
    ...override,
    updatedAt: override.updatedAt.toISOString(),
  })
}
