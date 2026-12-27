import {
  DEFAULT_VEST_SET,
  INVALID_REQUEST_ID,
  MAX_PLAYER_NAME,
  VEST_PALETTE,
} from "@meujogo/shared"
import { describe, expect, it } from "vitest"
import { AccountNameRequiredError } from "../../../kernel/account-name-required.error.js"
import type { GroupSummary, NewGroup, OwnedGroup } from "../domain/group.js"
import { GroupLimitReachedError } from "../domain/create-group-errors.js"
import { CreateGroup, type CreateGroupInput } from "./create-group.js"
import type {
  GroupRepository,
  OwnerInCreation,
} from "./ports/group-repository.js"

const now = () => new Date("2026-12-26T18:00:00Z")

const REQUEST_ID = "3f0c2b1e-8a4d-4c6f-9b7e-1d2a3c4b5e6f"

type Groups = Pick<GroupRepository, "createAs">

class FakeGroupRepository implements Groups, OwnerInCreation {
  readonly attempts: NewGroup[] = []
  readonly owned = new Map<string, OwnedGroup>()
  slugReads = 0
  ownership = { ownedGroups: 0, maxGroupsOwned: 1 }
  /** Runs once, between the reads and the write of an attempt. */
  meanwhile: (() => void) | undefined

  constructor(
    private readonly taken: Set<string> = new Set(),
    private readonly takenByOthersMeanwhile: string[] = []
  ) {}

  createAs<Result>(
    _ownerId: string,
    work: (owner: OwnerInCreation) => Promise<Result>
  ) {
    return work(this)
  }

  async readOwnership() {
    return this.ownership
  }

  async findTakenSlugs() {
    this.slugReads += 1
    return new Set(this.taken)
  }

  async findOwned(id: string) {
    return this.owned.get(id) ?? null
  }

  async create(group: NewGroup): Promise<GroupSummary | null> {
    this.attempts.push(group)
    this.meanwhile?.()
    this.meanwhile = undefined
    const race = this.takenByOthersMeanwhile.shift()
    if (race) {
      this.taken.add(race)
      return null
    }
    const id = group.id ?? "group_1"
    if (this.owned.has(id) || this.taken.has(group.slug)) return null
    return this.save(id, group.ownerId, group)
  }

  save(
    id: string,
    ownerId: string | null,
    { slug, name }: Pick<NewGroup, "slug" | "name">
  ): GroupSummary {
    const group: GroupSummary = {
      id,
      slug,
      name,
      role: "owner",
      emblemKey: null,
      accentColor: null,
    }
    this.taken.add(slug)
    this.owned.set(id, { ownerId, group })
    return group
  }
}

function create(groups: Groups, input: Partial<CreateGroupInput> = {}) {
  return new CreateGroup(groups, now).execute({
    name: "Racha",
    owner: { id: "user_1", name: "Guga" },
    ...input,
  })
}

const DEFAULT_SETTINGS = {
  fieldPlayersPerTeam: 4,
  maxTeams: 3,
  sessionDurationMin: 60,
  matchDurationMin: 10,
  changeoverEnabled: false,
  changeoverMin: 2,
  goalkeeperMode: "fixed",
  rotationMode: "two_in_a_row",
  leftoverPolicy: "rotate_loser",
  assistsEnabled: true,
  drawMode: "balanced",
  eloKFactor: 32,
  initialElo: 1200,
  requiresApproval: false,
}

describe("CreateGroup (UC-01)", () => {
  it("hands over the whole group with the defaults (A1, RN-010)", async () => {
    const groups = new FakeGroupRepository()

    await create(groups, { name: "Racha do Bolão" })

    expect(groups.attempts).toEqual([
      {
        name: "Racha do Bolão",
        slug: "racha-do-bolao",
        ownerId: "user_1",
        plan: {
          plan: "free",
          showAds: true,
          historyMonths: null,
          maxPlayers: null,
        },
        settings: DEFAULT_SETTINGS,
        season: { name: "2026", startsOn: "2026-12-26" },
        ownerPlayer: {
          name: "Guga",
          nickname: null,
          position: "outfield",
          type: "regular",
          status: "active",
          elo: 1200,
          skill: "medium",
          fieldPosition: "midfield",
          pace: "medium",
          attributesRatedAt: null,
        },
        venue: {
          name: null,
          address: null,
          mapsUrl: null,
          vestSet: [
            { name: "Amarelo", hex: "#F2C200", isDefault: true },
            { name: "Vermelho", hex: "#D93636", isDefault: true },
            { name: "Preto", hex: "#1C1426", isDefault: true },
          ],
          isDefault: true,
        },
      },
    ])
  })

  it("uses the answers and keeps the defaults of the rest", async () => {
    const groups = new FakeGroupRepository()
    const vestSet = VEST_PALETTE.slice(2, 6).map((color) => ({
      ...color,
      isDefault: true,
    }))

    await create(groups, {
      goalkeeperMode: "none",
      fieldPlayersPerTeam: 6,
      rotationMode: "winner_stays",
      venue: { name: "Arena", mapsUrl: "https://maps.example/x", vestSet },
    })

    expect(groups.attempts[0]).toMatchObject({
      settings: {
        ...DEFAULT_SETTINGS,
        goalkeeperMode: "none",
        fieldPlayersPerTeam: 6,
        rotationMode: "winner_stays",
      },
      venue: {
        name: "Arena",
        address: null,
        mapsUrl: "https://maps.example/x",
        vestSet,
        isDefault: true,
      },
    })
  })

  it("refuses a venue without a vest per team and creates nothing (RN-014)", async () => {
    const groups = new FakeGroupRepository()
    const vestSet = DEFAULT_VEST_SET.slice(0, 2)

    await expect(
      create(groups, { venue: { name: "Arena", vestSet } })
    ).rejects.toMatchObject({ code: "not_enough_default_vests" })
    expect(groups.attempts).toEqual([])
  })

  it("cuts the account name in 60 for the player only (RN-230)", async () => {
    const groups = new FakeGroupRepository()

    await create(groups, { owner: { id: "user_1", name: "🔥".repeat(61) } })

    expect(groups.attempts[0]?.ownerPlayer.name).toBe("🔥".repeat(60))
  })

  it.each([
    ["a".repeat(MAX_PLAYER_NAME + 1), "a".repeat(MAX_PLAYER_NAME)],
    ["  Ana\u0000Bia ", "Ana Bia"],
    [`${"\u200b".repeat(60)}Guga`, "Guga"],
  ])("names the player of the account %j as %j", async (name, playerName) => {
    const groups = new FakeGroupRepository()

    await create(groups, { owner: { id: "user_1", name } })

    expect(groups.attempts[0]?.ownerPlayer.name).toBe(playerName)
  })

  it.each([null, "", "\u200b"])(
    "creates nothing for an account named %j (RN-230)",
    async (name) => {
      const groups = new FakeGroupRepository()

      await expect(
        create(groups, { owner: { id: "user_1", name } })
      ).rejects.toBeInstanceOf(AccountNameRequiredError)
      expect(groups.attempts).toEqual([])
    }
  )

  it("returns the group with the owner role (RN-150)", async () => {
    await expect(create(new FakeGroupRepository())).resolves.toMatchObject({
      slug: "racha",
      name: "Racha",
      role: "owner",
    })
  })
})

describe("CreateGroup slug (RN-015)", () => {
  it.each([
    ["Força Açaí", "forca-acai"],
    ["⚽🔥", "grupo"],
    [`${"á".repeat(49)} racha`, "a".repeat(49)],
  ])("makes the slug of %s", async (name, slug) => {
    await expect(
      create(new FakeGroupRepository(), { name })
    ).resolves.toMatchObject({ slug })
  })

  it("uses the first free suffix when the slug is taken", async () => {
    const groups = new FakeGroupRepository(new Set(["racha", "racha-2"]))

    await expect(create(groups)).resolves.toMatchObject({ slug: "racha-3" })
  })

  it.each([undefined, REQUEST_ID])(
    "tries again when someone takes the slug meanwhile, with request %s",
    async (requestId) => {
      const groups = new FakeGroupRepository(new Set(), ["racha"])

      await expect(create(groups, { requestId })).resolves.toMatchObject({
        slug: "racha-2",
      })
      expect(groups.slugReads).toBe(2)
    }
  )

  it("gives up after five lost races", async () => {
    const groups = new FakeGroupRepository(new Set(), [
      "racha",
      "racha-2",
      "racha-3",
      "racha-4",
      "racha-5",
    ])

    await expect(create(groups)).rejects.toThrow("free slug")
    expect(groups.attempts).toHaveLength(5)
  })
})

describe("CreateGroup with a request id", () => {
  const refusal = {
    code: "validation_failed",
    details: { fields: { requestId: [INVALID_REQUEST_ID] } },
  }

  it("gives it to the group", async () => {
    const groups = new FakeGroupRepository()

    await expect(
      create(groups, { requestId: REQUEST_ID })
    ).resolves.toMatchObject({ id: REQUEST_ID })
    expect(groups.attempts[0]?.id).toBe(REQUEST_ID)
  })

  it("returns the group already created, even with other answers", async () => {
    const groups = new FakeGroupRepository()
    const first = await create(groups, { requestId: REQUEST_ID })

    const again = await create(groups, {
      requestId: REQUEST_ID,
      name: "Outro",
      goalkeeperMode: "none",
      venue: { name: "Arena", vestSet: [] },
    })

    expect(again).toEqual(first)
    expect(groups.attempts).toHaveLength(1)
  })

  it("returns the group already created to who reached the limit (RN-175)", async () => {
    const groups = new FakeGroupRepository()
    const first = await create(groups, { requestId: REQUEST_ID })
    groups.ownership.ownedGroups = 1

    await expect(create(groups, { requestId: REQUEST_ID })).resolves.toEqual(
      first
    )
    await expect(
      create(groups, { requestId: crypto.randomUUID() })
    ).rejects.toBeInstanceOf(GroupLimitReachedError)
    expect(groups.attempts).toHaveLength(1)
  })

  it("returns the group that a simultaneous request created", async () => {
    const groups = new FakeGroupRepository()
    groups.meanwhile = () =>
      groups.save(REQUEST_ID, "user_1", { slug: "racha", name: "Racha" })

    await expect(
      create(groups, { requestId: REQUEST_ID })
    ).resolves.toMatchObject({ id: REQUEST_ID, slug: "racha" })
    expect(groups.attempts).toHaveLength(1)
  })

  it.each(["user_2", null])(
    "refuses the id of a group owned by %s, before or during the request",
    async (ownerId) => {
      const theirs = { slug: "deles", name: "Deles" }
      const before = new FakeGroupRepository()
      before.save(REQUEST_ID, ownerId, theirs)
      const during = new FakeGroupRepository()
      during.meanwhile = () => during.save(REQUEST_ID, ownerId, theirs)

      for (const groups of [before, during]) {
        await expect(
          create(groups, { requestId: REQUEST_ID })
        ).rejects.toMatchObject(refusal)
      }
      expect(before.attempts).toEqual([])
      expect(during.attempts).toHaveLength(1)
    }
  )
})

describe("CreateGroup with the id of a group of others, at the limit (RN-175)", () => {
  it.each(["user_2", null])(
    "answers the group owned by %s like an id that nobody uses",
    async (ownerId) => {
      const groups = new FakeGroupRepository()
      groups.ownership.ownedGroups = 1
      groups.save(REQUEST_ID, ownerId, { slug: "deles", name: "Deles" })

      for (const requestId of [REQUEST_ID, crypto.randomUUID()]) {
        await expect(create(groups, { requestId })).rejects.toBeInstanceOf(
          GroupLimitReachedError
        )
      }
      expect(groups.attempts).toEqual([])
    }
  )
})

describe("CreateGroup by who already owns groups (RN-175)", () => {
  it.each([
    [1, 1],
    [2, 1],
    [2, 2],
    [0, 0],
  ])(
    "refuses who owns %i with a limit of %i and creates nothing",
    async (ownedGroups, maxGroupsOwned) => {
      const groups = new FakeGroupRepository()
      groups.ownership = { ownedGroups, maxGroupsOwned }

      await expect(create(groups)).rejects.toBeInstanceOf(
        GroupLimitReachedError
      )
      expect(groups.attempts).toEqual([])
    }
  )

  it("accepts who has a higher limit", async () => {
    const groups = new FakeGroupRepository()
    groups.ownership = { ownedGroups: 1, maxGroupsOwned: 2 }

    await expect(create(groups)).resolves.toMatchObject({ slug: "racha" })
  })

  it("checks the limit again on every attempt", async () => {
    const groups = new FakeGroupRepository(new Set(), ["racha"])
    groups.meanwhile = () => {
      groups.ownership.ownedGroups = 1
    }

    await expect(create(groups)).rejects.toBeInstanceOf(GroupLimitReachedError)
    expect(groups.attempts).toHaveLength(1)
  })
})
