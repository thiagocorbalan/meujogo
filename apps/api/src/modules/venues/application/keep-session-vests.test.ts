import { beforeEach, describe, expect, it } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { Venue, VenueChanges, Vest } from "../domain/venue.js"
import { KeepSessionVests } from "./keep-session-vests.js"
import type { GroupVenues, VenueRepository } from "./ports/venue-repository.js"

const BLUE: Vest = { name: "Azul", hex: "#2F6FD6", isDefault: true }
const LIME = { name: "Lima", hex: "#AADD00" }
const arena = { groupId: "group_1", venueId: "arena" }

function vests(count: number): Vest[] {
  return Array.from({ length: count }, (_, index) => ({
    name: `Cor ${index}`,
    hex: `#0000${String(index).padStart(2, "0")}`,
    isDefault: false,
  }))
}

/** One venue, "arena", in "group_1". */
class FakeVenues implements Pick<VenueRepository, "change"> {
  readonly locked: string[] = []
  readonly changes: VenueChanges[] = []
  venue: Venue = {
    id: "arena",
    name: "Arena",
    address: null,
    mapsUrl: null,
    vestSet: [BLUE],
    isDefault: true,
    archivedAt: null,
  }

  change<Result>(
    groupId: string,
    work: (venues: GroupVenues) => Promise<Result>
  ) {
    this.locked.push(groupId)
    const venues: Partial<GroupVenues> = {
      find: async (venueId) =>
        groupId === "group_1" && venueId === "arena" ? this.venue : null,
      update: async (_venueId, changes) => {
        this.changes.push(changes)
        this.venue = { ...this.venue, ...changes }
        return this.venue
      },
    }
    return work(venues as GroupVenues)
  }
}

let venues: FakeVenues
let keep: KeepSessionVests

beforeEach(() => {
  venues = new FakeVenues()
  keep = new KeepSessionVests(venues)
})

describe("KeepSessionVests (RN-013, RN-014)", () => {
  it("holds the venues of the group without changing them", async () => {
    await keep.lock("group_1")

    expect(venues.locked).toEqual(["group_1"])
    expect(venues.changes).toEqual([])
  })

  it("adds the color as an extra, after the ones of the venue", async () => {
    await expect(keep.addExtra(arena, LIME)).resolves.toBe("added")

    expect(venues.changes).toEqual([
      { vestSet: [BLUE, { ...LIME, isDefault: false }] },
    ])
  })

  it("leaves a color that the venue already has as it is", async () => {
    await expect(
      keep.addExtra(arena, { name: "Azul royal", hex: BLUE.hex })
    ).resolves.toBe("kept")

    expect(venues.changes).toEqual([])
  })

  it.each(["azul", " A\u200bZUL "])(
    "refuses another color with the name %j",
    async (name) => {
      await expect(keep.addExtra(arena, { name, hex: LIME.hex })).resolves.toBe(
        "name_taken"
      )

      expect(venues.changes).toEqual([])
    }
  )

  it("fills the vest set up to 30 colors", async () => {
    venues.venue = { ...venues.venue, vestSet: vests(29) }

    await expect(keep.addExtra(arena, LIME)).resolves.toBe("added")
    await expect(
      keep.addExtra(arena, { name: "Vinho", hex: "#660022" })
    ).resolves.toBe("vest_set_full")
    expect(venues.venue.vestSet).toHaveLength(30)
  })

  it("adds to an archived venue, which the game may still use", async () => {
    venues.venue = { ...venues.venue, isDefault: false, archivedAt: new Date() }

    await expect(keep.addExtra(arena, LIME)).resolves.toBe("added")
    expect(venues.venue.vestSet).toHaveLength(2)
  })

  it("does not reach the venue of another group (RN-002)", async () => {
    await expect(
      keep.addExtra({ ...arena, groupId: "group_2" }, LIME)
    ).rejects.toThrow(NotFoundError)
    expect(venues.changes).toEqual([])
  })
})
