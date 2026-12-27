import { NotFoundError } from "../../../kernel/domain-error.js"
import type { Flag } from "../domain/flag.js"
import type { FlagRepository } from "./ports/flag-repository.js"

export class ChangeFlagDefault {
  constructor(private readonly flags: Pick<FlagRepository, "changeDefault">) {}

  async execute(
    key: string,
    enabledByDefault: boolean
  ): Promise<{ flag: Flag; previous: boolean }> {
    const changed = await this.flags.changeDefault(key, enabledByDefault)
    if (!changed) throw new NotFoundError()
    return changed
  }
}
