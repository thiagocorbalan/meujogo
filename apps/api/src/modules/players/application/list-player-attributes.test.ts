import { describe, expect, it } from "vitest"
import {
  newPlayer,
  type GoalkeeperMode,
  type Player,
  type PlayerStatus,
} from "../domain/player.js"
import { ListPlayerAttributes } from "./list-player-attributes.js"

const now = new Date("2026-12-26T18:00:00Z")

function player(name: string, extra: Partial<Player> = {}): Player {
  return {
    ...newPlayer({ name }, { initialElo: 1200, now }),
    id: name,
    userId: null,
    avatarKey: null,
    removedAt: null,
    ...extra,
  }
}

const ROWS = [
  player("Avaliado", { attributesRatedAt: now }),
  player("Goleiro", { position: "goalkeeper" }),
  player("Inativo", { status: "inactive" }),
  player("Lesionado", { status: "injured" }),
  player("Lesionado avaliado", { status: "injured", attributesRatedAt: now }),
  player("Lesionado goleiro", { status: "injured", position: "goalkeeper" }),
  player("Pendente"),
]

class FakePlayers {
  constructor(private readonly goalkeeperMode: GoalkeeperMode) {}

  async findGoalkeeperMode(groupId: string) {
    return groupId === "group_1" ? this.goalkeeperMode : "fixed"
  }

  async list(filter: { groupId: string; status?: PlayerStatus }) {
    if (filter.groupId !== "group_1") return []
    return ROWS.filter(
      ({ status }) => !filter.status || status === filter.status
    )
  }
}

async function namesFor(
  goalkeeperMode: GoalkeeperMode,
  filter: { groupId?: string; rated?: boolean } = {}
) {
  const listed = await new ListPlayerAttributes(
    new FakePlayers(goalkeeperMode)
  ).execute({ groupId: "group_1", ...filter })
  return listed.map(({ name }) => name)
}

describe("ListPlayerAttributes (UC-39, RN-215)", () => {
  it.each(["fixed", "per_team"] as const)(
    "lists the active and injured outfield players, not rated first, with goalkeepers in %s",
    async (mode) => {
      expect(await namesFor(mode)).toEqual([
        "Lesionado",
        "Pendente",
        "Avaliado",
        "Lesionado avaliado",
      ])
    }
  )

  it("includes the goalkeepers when the group has no goalkeeper strategy", async () => {
    expect(await namesFor("none")).toEqual([
      "Goleiro",
      "Lesionado",
      "Lesionado goleiro",
      "Pendente",
      "Avaliado",
      "Lesionado avaliado",
    ])
  })

  it.each([
    [true, ["Avaliado", "Lesionado avaliado"]],
    [false, ["Lesionado", "Pendente"]],
  ])("with rated %s, lists %j", async (rated, names) => {
    expect(await namesFor("fixed", { rated })).toEqual(names)
  })

  it("asks only for the group received (RN-002)", async () => {
    expect(await namesFor("none", { groupId: "group_2" })).toEqual([])
  })
})
