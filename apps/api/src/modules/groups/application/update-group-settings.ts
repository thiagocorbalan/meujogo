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
    changes: GroupSettingsUpdate
  }): Promise<GroupSettingsWithVenue> {
    const { defaultVenueId, ...parameters } = input.changes
    const { maxTeams } = parameters
    return this.settings.change(input.groupId, async (settings) => {
      const venue =
        defaultVenueId === undefined
          ? await settings.findDefaultVenue()
          : await chosenVenue(settings, defaultVenueId)
      const changesVests =
        maxTeams !== undefined || defaultVenueId !== undefined
      if (venue && changesVests) {
        requireVestPerTeam(venue, maxTeams ?? settings.current.maxTeams)
      }
      if (venue && !venue.isDefault) await settings.makeVenueDefault(venue.id)
      const saved = hasChanges(parameters)
        ? await settings.save(parameters)
        : settings.current
      return { ...saved, defaultVenueId: venue?.id ?? null }
    })
  }
}

function hasChanges(parameters: object): boolean {
  return Object.values(parameters).some((value) => value !== undefined)
}

/** A group with a default venue can change it, but not go back to none. */
async function chosenVenue(
  settings: LockedGroupSettings,
  venueId: string | null
): Promise<SettingsVenue | null> {
  if (venueId === null) {
    if (await settings.findDefaultVenue()) throw new InvalidDefaultVenueError()
    return null
  }
  const venue = await settings.findActiveVenue(venueId)
  if (!venue) throw new InvalidDefaultVenueError()
  return venue
}
