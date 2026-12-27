import { InvalidDefaultVenueError } from "../domain/group-settings-errors.js"
import {
  requireVestPerTeam,
  type GroupSettingsUpdate,
  type GroupSettingsWithVenue,
  type SettingsVenue,
} from "../domain/group-settings.js"
import type {
  GroupSettingsRepository,
  LockedGroupSettings,
} from "./ports/group-settings-repository.js"

export class UpdateGroupSettings {
  constructor(
    private readonly settings: Pick<GroupSettingsRepository, "change">
  ) {}

  execute(input: {
    groupId: string
    settings: GroupSettingsUpdate
  }): Promise<GroupSettingsWithVenue> {
    const { defaultVenueId, ...parameters } = input.settings
    return this.settings.change(input.groupId, async (settings) => {
      const venue = await chosenVenue(settings, defaultVenueId)
      if (venue) requireVestPerTeam(venue, parameters.maxTeams)
      if (venue && !venue.isDefault) await settings.makeVenueDefault(venue.id)
      const saved = await settings.save(parameters)
      return { ...saved, defaultVenueId: venue?.id ?? null }
    })
  }
}

/** A group with a default venue can change it, but not go back to none. */
async function chosenVenue(
  settings: LockedGroupSettings,
  venueId: string | null
): Promise<SettingsVenue | null> {
  if (venueId === null) {
    if (await settings.hasDefaultVenue()) throw new InvalidDefaultVenueError()
    return null
  }
  const venue = await settings.findActiveVenue(venueId)
  if (!venue) throw new InvalidDefaultVenueError()
  return venue
}
