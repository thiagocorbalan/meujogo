import { describe, expect, it } from "vitest"
import type { GroupDetail, GroupSummary, NewGroup } from "../domain/group.js"
import { CreateGroup } from "./create-group.js"
import type { GroupRepository } from "./ports/group-repository.js"

const now = () => new Date("2026-12-26T18:00:00Z")

class FakeGroupRepository implements GroupRepository {
  readonly attempts: NewGroup[] = []
  slugReads = 0

  constructor(
    private readonly taken: Set<string> = new Set(),
    private readonly takenByOthersMeanwhile: string[] = []
  ) {}

  async findTakenSlugs() {
    this.slugReads += 1
    return new Set(this.taken)
  }

  async create(group: NewGroup): Promise<GroupSummary | null> {
    this.attempts.push(group)
    const race = this.takenByOthersMeanwhile.shift()
    if (race) {
      this.taken.add(race)
      return null
    }
    return {
      id: "group_1",
      slug: group.slug,
      name: group.name,
      role: "owner",
      emblemUrl: null,
      accentColor: null,
    }
  }

  async listByMember(): Promise<GroupSummary[]> {
    throw new Error("not used")
  }

  async findDetail(): Promise<GroupDetail> {
    throw new Error("not used")
  }
}

function create(groups: GroupRepository, name = "Racha") {
  return new CreateGroup(groups, now).execute({ name, ownerId: "user_1" })
}

describe("CreateGroup (UC-01)", () => {
  it("hands over the whole group: plan, settings, season and owner", async () => {
    const groups = new FakeGroupRepository()

    await create(groups, "Racha do Bolão")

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
        settings: {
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
        },
        season: { name: "2026", startsOn: "2026-12-26" },
      },
    ])
  })

  it("returns the group with the owner role (RN-150)", async () => {
    await expect(create(new FakeGroupRepository())).resolves.toMatchObject({
      slug: "racha",
      name: "Racha",
      role: "owner",
    })
  })

  it("uses the first free suffix when the slug is taken (RN-015)", async () => {
    const groups = new FakeGroupRepository(new Set(["racha", "racha-2"]))

    await expect(create(groups)).resolves.toMatchObject({ slug: "racha-3" })
  })

  it("tries again when someone takes the slug meanwhile (RN-015)", async () => {
    const groups = new FakeGroupRepository(new Set(), ["racha"])

    await expect(create(groups)).resolves.toMatchObject({ slug: "racha-2" })
    expect(groups.slugReads).toBe(2)
  })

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
