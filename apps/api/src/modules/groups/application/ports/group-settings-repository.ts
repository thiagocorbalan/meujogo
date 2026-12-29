import type {
  EditableGroupSettings,
  GroupSettings,
  GroupSettingsWithVenue,
  SettingsVenue,
} from "../../domain/group-settings.js"

export const GROUP_SETTINGS_REPOSITORY = Symbol("GroupSettingsRepository")

/** The settings of one group, while nobody else can change them or its venues. */
export interface LockedGroupSettings {
  readonly current: GroupSettings
  findDefaultVenue(): Promise<SettingsVenue | null>
  /** `null` means that the group has no such venue, or that it is archived. */
  findActiveVenue(venueId: string): Promise<SettingsVenue | null>
  /** Takes the mark from the previous default venue. */
  makeVenueDefault(venueId: string): Promise<void>
  /** At least one; the others stay as they are. */
  save(changes: Partial<EditableGroupSettings>): Promise<GroupSettings>
}

export interface GroupSettingsRepository {
  find(groupId: string): Promise<GroupSettingsWithVenue>
  /**
   * One change at a time in each group, saved whole or not at all.
   * Throws `SettingsBusyError` when the turn takes too long to come.
   */
  change<Result>(
    groupId: string,
    work: (settings: LockedGroupSettings) => Promise<Result>
  ): Promise<Result>
}
