import type { Flag } from "../domain/flag.js"
import type { FlagRepository } from "./ports/flag-repository.js"

export class ListFlags {
  constructor(private readonly flags: Pick<FlagRepository, "list">) {}

  execute(): Promise<Flag[]> {
    return this.flags.list()
  }
}
