import {
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common"
import { Reflector } from "@nestjs/core"
import type { FeatureFlagKey } from "@meujogo/shared"
import { NotFoundError } from "../kernel/domain-error.js"
import { FEATURE_FLAGS, type FeatureFlags } from "../kernel/feature-flags.js"
import type { GroupRequest } from "./group-role.guard.js"

export const REQUIRED_FLAG = Symbol("RequiredFlag")

@Injectable()
export class FeatureFlagGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(FEATURE_FLAGS)
    private readonly flags: FeatureFlags<FeatureFlagKey>
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { groupAccess } = context
      .switchToHttp()
      .getRequest<Partial<GroupRequest>>()
    if (!groupAccess) throw new Error("Flag asked before the role in the group")
    for (const key of this.requiredFlags(context)) {
      const isEnabled = await this.flags.isEnabled(key, groupAccess.groupId)
      if (!isEnabled) throw new NotFoundError()
    }
    return true
  }

  private requiredFlags(context: ExecutionContext): FeatureFlagKey[] {
    const keys = this.reflector
      .getAll<(FeatureFlagKey | undefined)[]>(REQUIRED_FLAG, [
        context.getClass(),
        context.getHandler(),
      ])
      .filter((key) => key !== undefined)
    if (keys.length === 0) throw new Error("Flag guard without a flag")
    return keys
  }
}
