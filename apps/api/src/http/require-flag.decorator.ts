import { SetMetadata, UseGuards, applyDecorators } from "@nestjs/common"
import type { FeatureFlagKey } from "@meujogo/shared"
import { FeatureFlagGuard, REQUIRED_FLAG } from "./feature-flag.guard.js"

/**
 * Goes above `@RequireGroupRole`: decorators apply from the bottom up, and the
 * flag is the one of the group that the role has already checked.
 */
export function RequireFlag(key: FeatureFlagKey) {
  return applyDecorators(
    SetMetadata(REQUIRED_FLAG, key),
    UseGuards(FeatureFlagGuard)
  )
}
