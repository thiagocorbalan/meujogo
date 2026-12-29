import { NotFoundError } from "../../../kernel/domain-error.js"
import { FlagInUseError } from "../domain/flag-errors.js"
import type { FlagRepository } from "./ports/flag-repository.js"

export class RemoveFlag {
  constructor(
    private readonly flags: Pick<FlagRepository, "exists" | "remove">,
    private readonly keysInCode: readonly string[]
  ) {}

  async execute(key: string): Promise<{ previous: boolean }> {
    if (this.keysInCode.includes(key) && (await this.flags.exists(key))) {
      throw new FlagInUseError()
    }
    const removed = await this.flags.remove(key)
    if (!removed) throw new NotFoundError()
    return removed
  }
}
