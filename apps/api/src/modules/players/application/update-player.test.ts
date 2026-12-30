import { beforeEach, describe, expect, it } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import type { Player } from "../domain/player.js"
import { UpdatePlayer } from "./update-player.js"

const ref = { groupId: "group_1", playerId: "player_1" }
const edit = { ...ref, changedBy: "ana" }
const GUGA = { id: "player_1", name: "Guga" } as Player

let steps: string[]
let found: Player | null
let refusal: Error | null

const transactions: TransactionRunner = {
  run: async (work) => {
    steps.push("begin")
    try {
      const result = await work()
      steps.push("commit")
      return result
    } catch (error) {
      steps.push("rollback")
      throw error
    }
  },
}
const games = {
  moveToGoal: async ({ groupId, playerId, changedBy }: typeof edit) => {
    steps.push(`games ${groupId} ${playerId} ${changedBy}`)
    if (refusal) throw refusal
    return true
  },
}
const openGames = {
  playersChanged: (groupId: string) => void steps.push(`tell ${groupId}`),
}
const players = {
  update: async (_ref: typeof ref, changes: object) => {
    steps.push(`player ${Object.keys(changes).join()}`)
    return found && { previous: found, current: found }
  },
}
const updatePlayer = new UpdatePlayer(
  players,
  games,
  transactions,
  openGames,
  () => new Date()
)

beforeEach(() => {
  steps = []
  found = GUGA
  refusal = null
})

describe("UpdatePlayer (RN-036)", () => {
  it("takes the player to the goal of the games before writing a goalkeeper, in one transaction", async () => {
    const changes = { name: "Guga", position: "goalkeeper" } as const

    await expect(updatePlayer.execute(edit, changes)).resolves.toBe(GUGA)
    expect(steps).toEqual([
      "begin",
      "games group_1 player_1 ana",
      "player name,position",
      "commit",
      "tell group_1",
    ])
  })

  it("writes nothing of the edit when the goal has no room", async () => {
    refusal = new Error("refused")

    await expect(
      updatePlayer.execute(edit, { name: "Novo", position: "goalkeeper" })
    ).rejects.toThrow(refusal)
    expect(steps).toEqual(["begin", "games group_1 player_1 ana", "rollback"])
  })

  it.each([{ name: "Novo" }, { position: "outfield" as const }])(
    "does not touch the games with %j",
    async (changes) => {
      refusal = new Error("refused")

      await expect(updatePlayer.execute(edit, changes)).resolves.toBe(GUGA)
      expect(steps.join()).not.toContain("games")
    }
  )

  it("answers that the group has no such player", async () => {
    found = null

    await expect(
      updatePlayer.execute(edit, { position: "goalkeeper" })
    ).rejects.toThrow(NotFoundError)
    expect(steps.at(-1)).toBe("rollback")
  })
})
