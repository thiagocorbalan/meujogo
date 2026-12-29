import { beforeEach, describe, expect, it } from "vitest"
import { NotEnoughDefaultVestsError } from "../../../kernel/default-vests.js"
import { InvalidDefaultVenueError } from "../domain/group-settings-errors.js"
import {
  DEFAULT_GROUP_SETTINGS,
  type EditableGroupSettings,
  type GroupSettings,
  type GroupSettingsUpdate,
  type SettingsVenue,
} from "../domain/group-settings.js"
import { GetGroupSettings } from "./get-group-settings.js"
import type {
  GroupSettingsRepository,
  LockedGroupSettings,
} from "./ports/group-settings-repository.js"
import { UpdateGroupSettings } from "./update-group-settings.js"

function venue(id: string, colors: number, isDefault = false): SettingsVenue {
  return {
    id,
    isDefault,
    vestSet: Array.from({ length: colors }, () => ({ isDefault: true })),
  }
}

/** One group, "group_1", whose venues are all active. */
class FakeSettings implements GroupSettingsRepository {
  saved: GroupSettings = DEFAULT_GROUP_SETTINGS
  writes: string[] = []
  private venues: SettingsVenue[] = []

  given(...venues: SettingsVenue[]) {
    this.venues = venues
  }

  get defaults() {
    return this.venues.filter(({ isDefault }) => isDefault).map(({ id }) => id)
  }

  async find(groupId: string) {
    this.requireGroup(groupId)
    return { ...this.saved, defaultVenueId: this.defaults[0] ?? null }
  }

  async change<Result>(
    groupId: string,
    work: (settings: LockedGroupSettings) => Promise<Result>
  ) {
    this.requireGroup(groupId)
    return work({
      current: this.saved,
      findDefaultVenue: async () =>
        this.venues.find(({ isDefault }) => isDefault) ?? null,
      findActiveVenue: async (venueId) =>
        this.venues.find(({ id }) => id === venueId) ?? null,
      makeVenueDefault: async (venueId) => {
        this.writes.push(`default ${venueId}`)
        this.venues = this.venues.map((row) => ({
          ...row,
          isDefault: row.id === venueId,
        }))
      },
      save: async (settings: Partial<EditableGroupSettings>) => {
        this.writes.push("settings")
        this.saved = { ...this.saved, ...settings }
        return this.saved
      },
    })
  }

  private requireGroup(groupId: string) {
    if (groupId !== "group_1") throw new Error("Group without settings")
  }
}

const PARAMETERS: EditableGroupSettings = {
  fieldPlayersPerTeam: 5,
  maxTeams: 3,
  sessionDurationMin: 90,
  matchDurationMin: 7,
  changeoverEnabled: true,
  changeoverMin: 0,
  goalkeeperMode: "none",
  rotationMode: "winner_stays",
  leftoverPolicy: "distribute",
  assistsEnabled: false,
  drawMode: "random",
  eloKFactor: 64,
  requiresApproval: true,
}

let settings: FakeSettings

beforeEach(() => {
  settings = new FakeSettings()
})

const change = (changes: GroupSettingsUpdate) =>
  new UpdateGroupSettings(settings).execute({ groupId: "group_1", changes })

const update = (changes: GroupSettingsUpdate = {}) =>
  change({ ...PARAMETERS, defaultVenueId: null, ...changes })

describe("GetGroupSettings (RN-010)", () => {
  it("reads the settings and the default venue of the group", async () => {
    settings.given(venue("a", 3), venue("b", 3, true))

    await expect(
      new GetGroupSettings(settings).execute("group_1")
    ).resolves.toEqual({ ...DEFAULT_GROUP_SETTINGS, defaultVenueId: "b" })
  })
})

describe("UpdateGroupSettings (UC-05)", () => {
  it("saves the parameters and answers them with the initial ELO", async () => {
    const saved = { ...PARAMETERS, initialElo: 1200 }

    await expect(update()).resolves.toEqual({ ...saved, defaultVenueId: null })
    expect(settings.saved).toEqual(saved)
    expect(settings.writes).toEqual(["settings"])
  })

  it("moves the default venue (RN-013)", async () => {
    settings.given(venue("a", 3, true), venue("b", 3))

    await expect(update({ defaultVenueId: "b" })).resolves.toMatchObject({
      defaultVenueId: "b",
    })
    expect(settings.defaults).toEqual(["b"])
  })

  it("leaves the mark alone when the venue is already the default", async () => {
    settings.given(venue("a", 3, true))

    await update({ defaultVenueId: "a" })

    expect(settings.writes).toEqual(["settings"])
  })

  it.each([null, "missing"])(
    "refuses to go from a default venue to %s, and writes nothing",
    async (defaultVenueId) => {
      settings.given(venue("a", 3, true))

      await expect(update({ defaultVenueId })).rejects.toBeInstanceOf(
        InvalidDefaultVenueError
      )
      expect(settings.writes).toEqual([])
    }
  )

  it("checks the colors of the venue that stays, and writes nothing (RN-014)", async () => {
    settings.given(venue("a", 6, true), venue("b", 3))

    await expect(
      update({ maxTeams: 4, defaultVenueId: "b" })
    ).rejects.toBeInstanceOf(NotEnoughDefaultVestsError)
    expect(settings.writes).toEqual([])
  })

  it("has no colors to check without a default venue", async () => {
    settings.given(venue("a", 2))

    await expect(update({ maxTeams: 6 })).resolves.toMatchObject({
      maxTeams: 6,
      defaultVenueId: null,
    })
  })

  it("changes only what came, and answers everything", async () => {
    settings.given(venue("a", 3, true))

    await expect(change({ eloKFactor: 40 })).resolves.toEqual({
      ...DEFAULT_GROUP_SETTINGS,
      eloKFactor: 40,
      defaultVenueId: "a",
    })
    await change({ requiresApproval: true })

    expect(settings.saved).toEqual({
      ...DEFAULT_GROUP_SETTINGS,
      eloKFactor: 40,
      requiresApproval: true,
    })
    expect(settings.defaults).toEqual(["a"])
  })

  it("moves the default venue alone, without writing the parameters", async () => {
    settings.given(venue("a", 3, true), venue("b", 3))

    await expect(change({ defaultVenueId: "b" })).resolves.toEqual({
      ...DEFAULT_GROUP_SETTINGS,
      defaultVenueId: "b",
    })
    expect(settings.writes).toEqual(["default b"])
  })

  it.each([
    ["the teams, with the venue that is there", { maxTeams: 4 }],
    ["the venue, with the teams that are there", { defaultVenueId: "b" }],
  ])(
    "checks the colors when only one side changes: %s (RN-014)",
    async (_what, changes) => {
      settings.given(venue("a", 3, true), venue("b", 2))

      await expect(change(changes)).rejects.toBeInstanceOf(
        NotEnoughDefaultVestsError
      )
      expect(settings.writes).toEqual([])
    }
  )

  it("accepts the same change when the result has enough colors", async () => {
    settings.given(venue("a", 4, true), venue("b", 3))

    await expect(change({ defaultVenueId: "b" })).resolves.toMatchObject({
      maxTeams: 3,
      defaultVenueId: "b",
    })
    await change({ defaultVenueId: "a" })
    await expect(change({ maxTeams: 4 })).resolves.toMatchObject({
      maxTeams: 4,
      defaultVenueId: "a",
    })
  })

  it("does not check the colors for who changed neither side", async () => {
    settings.given(venue("a", 2, true))

    await expect(change({ requiresApproval: true })).resolves.toMatchObject({
      requiresApproval: true,
      defaultVenueId: "a",
    })
  })
})
