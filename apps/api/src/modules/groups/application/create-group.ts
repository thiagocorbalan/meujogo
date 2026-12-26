import type { GroupSummary } from "../domain/group.js"
import { DEFAULT_GROUP_SETTINGS } from "../domain/group-settings.js"
import { openingSeason } from "../domain/opening-season.js"
import { FREE_PLAN } from "../domain/plan.js"
import { firstFreeSlug, slugify } from "../domain/slug.js"
import type { GroupRepository } from "./ports/group-repository.js"

const MAX_ATTEMPTS = 5

export class CreateGroup {
  constructor(
    private readonly groups: Pick<GroupRepository, "findTakenSlugs" | "create">,
    private readonly now: () => Date
  ) {}

  async execute(input: {
    name: string
    ownerId: string
  }): Promise<GroupSummary> {
    const base = slugify(input.name)
    const season = openingSeason(this.now())
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const taken = await this.groups.findTakenSlugs(base)
      const created = await this.groups.create({
        ...input,
        slug: firstFreeSlug(base, taken),
        plan: FREE_PLAN,
        settings: DEFAULT_GROUP_SETTINGS,
        season,
      })
      if (created) return created
    }
    throw new Error(`No free slug after ${MAX_ATTEMPTS} attempts`)
  }
}
