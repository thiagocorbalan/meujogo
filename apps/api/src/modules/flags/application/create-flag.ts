import type { Flag, NewFlag } from "../domain/flag.js"
import { FlagExistsError } from "../domain/flag-errors.js"
import type { FlagRepository } from "./ports/flag-repository.js"

export class CreateFlag {
  constructor(private readonly flags: Pick<FlagRepository, "create">) {}

  async execute(flag: NewFlag): Promise<Flag> {
    const created = await this.flags.create(flag)
    if (!created) throw new FlagExistsError()
    return created
  }
}
