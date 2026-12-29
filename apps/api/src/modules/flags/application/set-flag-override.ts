import { NotFoundError } from "../../../kernel/domain-error.js"
import type { FlagOverride } from "../domain/flag.js"
import type { FlagRepository, OverrideChange } from "./ports/flag-repository.js"

export class SetFlagOverride {
  constructor(private readonly flags: Pick<FlagRepository, "setOverride">) {}

  async execute(
    change: OverrideChange
  ): Promise<{ override: FlagOverride; previous: boolean | null }> {
    const set = await this.flags.setOverride(change)
    if (!set) throw new NotFoundError()
    return set
  }
}
