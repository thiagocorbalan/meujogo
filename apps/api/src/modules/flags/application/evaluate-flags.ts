import type { FeatureFlagKey } from "@meujogo/shared"
import type { FeatureFlags } from "../../../kernel/feature-flags.js"
import type { GroupFlag, GroupFlagReader } from "./ports/group-flag-reader.js"

export class EvaluateFlags implements FeatureFlags<FeatureFlagKey> {
  constructor(private readonly flags: GroupFlagReader) {}

  async isEnabled(key: FeatureFlagKey, groupId: string): Promise<boolean> {
    const enabled = await this.listEnabled(groupId)
    return enabled.includes(key)
  }

  async listEnabled(groupId: string): Promise<string[]> {
    const flags = await this.flags.listFor(groupId)
    return flags.filter(isOn).map(({ key }) => key)
  }
}

function isOn({ enabledByDefault, override }: GroupFlag): boolean {
  return override ?? enabledByDefault
}
