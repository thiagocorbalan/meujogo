import { beforeEach, describe, expect, it } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import { NotEnoughDefaultVestsError } from "../../../kernel/default-vests.js"
import { VenueArchivedError } from "../../../kernel/venue-archived.error.js"
import type { VenueRef } from "../../../kernel/venue-vests.js"
import {
  DefaultVenueRequiredError,
  VenueHasSessionsError,
  VenuesBusyError,
} from "../domain/venue-errors.js"
import type { NewVenue, Venue, VenueChanges } from "../domain/venue.js"
import { ArchiveVenue } from "./archive-venue.js"
import { CreateVenue } from "./create-venue.js"
import { DeleteVenue } from "./delete-venue.js"
import { ListVenues } from "./list-venues.js"
import { MakeVenueDefault } from "./make-venue-default.js"
import type { GroupVenues, VenueRepository } from "./ports/venue-repository.js"
import { UnarchiveVenue } from "./unarchive-venue.js"
import { UpdateVenue } from "./update-venue.js"

const now = new Date("2026-12-26T18:00:00Z")
const before = new Date("2026-01-01T00:00:00Z")

const THREE_COLORS = colors(3)

function colors(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    name: `Cor ${index}`,
    hex: `#00000${index}`,
    isDefault: true,
  }))
}

function venue(id: string, extra: Partial<Venue> = {}): Venue {
  return {
    id,
    name: id,
    address: null,
    mapsUrl: null,
    vestSet: THREE_COLORS,
    isDefault: false,
    archivedAt: null,
    ...extra,
  }
}

/** One group, "group_1"; any other group is empty. */
class FakeVenues implements VenueRepository {
  maxTeams = 3
  withSessions: string[] = []
  isChanging = false
  commitFails = false
  private venues: Venue[] = []

  given(...venues: Venue[]) {
    this.venues = venues
  }

  async list(groupId: string) {
    return groupId === "group_1" ? this.venues : []
  }

  async change<Result>(
    groupId: string,
    work: (venues: GroupVenues) => Promise<Result>
  ) {
    const find = async (venueId: string) =>
      (await this.list(groupId)).find(({ id }) => id === venueId) ?? null
    this.isChanging = true
    const result = await work({
      maxTeams: this.maxTeams,
      find,
      hasDefault: async () =>
        (await this.list(groupId)).some(({ isDefault }) => isDefault),
      create: async (input: NewVenue) => {
        const created = venue("created", input)
        this.venues = [...this.venues, created]
        return created
      },
      update: async (venueId: string, changes: VenueChanges) => {
        const updated = {
          ...venue(venueId),
          ...(await find(venueId)),
          ...changes,
        }
        this.venues = this.venues.map((row) =>
          row.id === venueId ? updated : row
        )
        return updated
      },
      unmarkDefault: async () => {
        this.venues = this.venues.map((row) => ({ ...row, isDefault: false }))
      },
      delete: async (venueId: string) => {
        if (this.withSessions.includes(venueId)) {
          throw new VenueHasSessionsError()
        }
        this.venues = this.venues.filter(({ id }) => id !== venueId)
      },
    })
    if (this.commitFails) throw new VenuesBusyError()
    this.isChanging = false
    return result
  }

  get saved() {
    return this.venues
  }
}

const ref = (venueId: string) => ({ groupId: "group_1", venueId })

let venues: FakeVenues
/** The venue of each time that its open games were told. */
let told: VenueRef[]
const openGames = {
  venueChanged: (changed: VenueRef) => {
    if (venues.isChanging) throw new Error("Told before the end of the write")
    told.push(changed)
  },
}

beforeEach(() => {
  venues = new FakeVenues()
  told = []
})

describe("ListVenues", () => {
  it("lists the venues of the group, archived ones too", async () => {
    const rows = [venue("a"), venue("b", { archivedAt: before })]
    venues.given(...rows)

    await expect(new ListVenues(venues).execute("group_1")).resolves.toEqual(
      rows
    )
    await expect(new ListVenues(venues).execute("group_2")).resolves.toEqual([])
  })
})

describe("CreateVenue (RN-013, RN-014)", () => {
  const create = (vestSet = THREE_COLORS) =>
    new CreateVenue(venues).execute({
      groupId: "group_1",
      venue: { name: "Arena", vestSet },
    })

  it("makes the first venue the default and fills in what is missing", async () => {
    await expect(create()).resolves.toEqual(
      venue("created", { name: "Arena", isDefault: true })
    )
  })

  it("leaves the mark where it is from the second on", async () => {
    venues.given(venue("a", { isDefault: true }))

    await expect(create()).resolves.toMatchObject({ isDefault: false })
    expect(venues.saved[0]?.isDefault).toBe(true)
  })

  it("refuses fewer default colors than teams and saves nothing", async () => {
    await expect(create(colors(2))).rejects.toEqual(
      new NotEnoughDefaultVestsError({
        vestSet: ["Faltam cores: o grupo joga com até 3 times."],
      })
    )
    expect(venues.saved).toEqual([])
  })
})

describe("UpdateVenue (RN-014)", () => {
  const update = (id: string, changes: VenueChanges) =>
    new UpdateVenue(venues, openGames).execute(ref(id), changes)

  it("changes only what comes", async () => {
    venues.given(venue("a", { address: "Rua A", isDefault: true }))

    await expect(update("a", { name: "Arena" })).resolves.toEqual(
      venue("a", { name: "Arena", address: "Rua A", isDefault: true })
    )
  })

  it("refuses fewer default colors than teams and changes nothing", async () => {
    venues.given(venue("a"))

    await expect(
      update("a", { name: "Arena", vestSet: colors(2) })
    ).rejects.toBeInstanceOf(NotEnoughDefaultVestsError)
    expect(venues.saved).toEqual([venue("a")])
  })

  it("does not check the colors when they do not change", async () => {
    venues.given(venue("a"))
    venues.maxTeams = 6

    await expect(update("a", { name: "Arena" })).resolves.toMatchObject({
      name: "Arena",
    })
  })
})

describe("MakeVenueDefault (RN-013, RN-014)", () => {
  const makeDefault = (id: string) =>
    new MakeVenueDefault(venues).execute(ref(id))

  it("moves the mark from the previous one", async () => {
    venues.given(venue("a", { isDefault: true }), venue("b"))

    await expect(makeDefault("b")).resolves.toEqual(
      venue("b", { isDefault: true })
    )
    expect(venues.saved).toEqual([venue("a"), venue("b", { isDefault: true })])
  })

  it("changes nothing on the one that already is, even without enough colors", async () => {
    const current = venue("a", { isDefault: true })
    venues.given(current)
    venues.maxTeams = 6

    await expect(makeDefault("a")).resolves.toEqual(current)
  })

  it.each([
    ["an archived venue", { archivedAt: before }, VenueArchivedError],
    ["too few colors", { vestSet: colors(2) }, NotEnoughDefaultVestsError],
  ])("refuses %s and keeps the mark", async (_reason, extra, refusal) => {
    const rows = [venue("a", { isDefault: true }), venue("b", extra)]
    venues.given(...rows)

    await expect(makeDefault("b")).rejects.toBeInstanceOf(refusal)
    expect(venues.saved).toEqual(rows)
  })
})

describe("ArchiveVenue (RN-013)", () => {
  const archive = (id: string) =>
    new ArchiveVenue(venues, () => now).execute(ref(id))

  it("saves the date, and repeating keeps the first one", async () => {
    venues.given(venue("a"), venue("b", { archivedAt: before }))

    await expect(archive("a")).resolves.toMatchObject({ archivedAt: now })
    await expect(archive("b")).resolves.toMatchObject({ archivedAt: before })
  })

  it("refuses the default venue", async () => {
    venues.given(venue("a", { isDefault: true }))

    await expect(archive("a")).rejects.toBeInstanceOf(DefaultVenueRequiredError)
    expect(venues.saved).toEqual([venue("a", { isDefault: true })])
  })
})

describe("UnarchiveVenue", () => {
  it("clears the date, and repeating is not an error", async () => {
    venues.given(venue("a", { archivedAt: before }))
    const unarchive = new UnarchiveVenue(venues)

    await expect(unarchive.execute(ref("a"))).resolves.toEqual(venue("a"))
    await expect(unarchive.execute(ref("a"))).resolves.toEqual(venue("a"))
  })
})

describe("DeleteVenue (RN-013)", () => {
  const remove = (id: string) => new DeleteVenue(venues).execute(ref(id))

  it("deletes only that venue", async () => {
    venues.given(venue("a"), venue("b"))

    await remove("b")
    expect(venues.saved).toEqual([venue("a")])
  })

  it("refuses the default venue, even with sessions", async () => {
    venues.given(venue("a", { isDefault: true }))
    venues.withSessions = ["a"]

    await expect(remove("a")).rejects.toBeInstanceOf(DefaultVenueRequiredError)
    expect(venues.saved).toHaveLength(1)
  })

  it("passes on the refusal of a venue with sessions", async () => {
    venues.given(venue("a"))
    venues.withSessions = ["a"]

    await expect(remove("a")).rejects.toBeInstanceOf(VenueHasSessionsError)
  })
})

describe("a venue the group does not have (RN-002)", () => {
  it.each([
    ["update", () => new UpdateVenue(venues, openGames)],
    ["make default", () => new MakeVenueDefault(venues)],
    ["archive", () => new ArchiveVenue(venues, () => now)],
    ["unarchive", () => new UnarchiveVenue(venues)],
    ["delete", () => new DeleteVenue(venues)],
  ])("is not found by %s", async (_name, useCase) => {
    venues.given(venue("a"))

    for (const target of [ref("b"), { groupId: "group_2", venueId: "a" }]) {
      // Too few colors on purpose: not found comes before the other refusals.
      await expect(
        useCase().execute(target, { vestSet: [] })
      ).rejects.toBeInstanceOf(NotFoundError)
    }
    expect(venues.saved).toEqual([venue("a")])
  })
})

describe("what the open games of a venue are told (UpdateVenue)", () => {
  const update = (changes: Partial<Venue>) =>
    new UpdateVenue(venues, openGames).execute(ref("arena"), changes)

  beforeEach(() => venues.given(venue("arena")))

  it.each([
    { name: "Arena Sul" },
    { address: "Rua A" },
    { mapsUrl: "https://maps.example/a" },
    { vestSet: colors(4) },
    { vestSet: THREE_COLORS.toReversed() },
    {
      vestSet: [
        { name: "Azul", hex: "#0000FF", isDefault: true },
        ...colors(3),
      ],
    },
  ])("tells %j once", async (changes) => {
    await update(changes)
    expect(told).toEqual([ref("arena")])

    await update(changes)
    expect(told).toHaveLength(1)
  })

  it("tells nothing when what comes is what is saved", async () => {
    await update({ name: "arena", address: null, vestSet: colors(3) })

    expect(told).toEqual([])
  })

  it("tells nothing when the write fails", async () => {
    venues.commitFails = true

    await expect(update({ name: "Arena Sul" })).rejects.toThrow(VenuesBusyError)

    expect(told).toEqual([])
  })
})
