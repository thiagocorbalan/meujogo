import type { FeatureFlagKey } from "@meujogo/shared"
import type { FeatureFlags } from "../../../kernel/feature-flags.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import type { GroupWithFlags } from "../domain/group.js"
import type { GroupRepository } from "./ports/group-repository.js"

export class GetGroup {
  constructor(
    private readonly groups: Pick<GroupRepository, "findDetail">,
    private readonly flags: Pick<FeatureFlags<FeatureFlagKey>, "listEnabled">
  ) {}

  async execute(access: GroupAccess): Promise<GroupWithFlags> {
    const [detail, enabledFlags] = await Promise.all([
      this.groups.findDetail(access),
      this.flags.listEnabled(access.groupId),
    ])
    return { ...detail, enabledFlags }
  }
}
