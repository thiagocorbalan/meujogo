import { NotFoundError } from "../../../kernel/domain-error.js"
import type { FlagRepository, OverrideRef } from "./ports/flag-repository.js"

export class RemoveFlagOverride {
  constructor(private readonly flags: Pick<FlagRepository, "removeOverride">) {}

  async execute(target: OverrideRef): Promise<{ previous: boolean }> {
    const removed = await this.flags.removeOverride(target)
    if (!removed) throw new NotFoundError()
    return removed
  }
}
