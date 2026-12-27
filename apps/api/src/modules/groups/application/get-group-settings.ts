import type { GroupSettingsWithVenue } from "../domain/group-settings.js"
import type { GroupSettingsRepository } from "./ports/group-settings-repository.js"

export class GetGroupSettings {
  constructor(
    private readonly settings: Pick<GroupSettingsRepository, "find">
  ) {}

  execute(groupId: string): Promise<GroupSettingsWithVenue> {
    return this.settings.find(groupId)
  }
}
