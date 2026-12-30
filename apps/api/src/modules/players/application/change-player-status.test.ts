import { beforeEach, describe, expect, it } from "vitest"
import { NotFoundError } from "../../../kernel/domain-error.js"
import type { PlayerGames } from "../../../kernel/player-games.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import type { Player } from "../domain/player.js"
import { ChangePlayerStatus } from "./change-player-status.js"
import { DeactivatePlayer } from "./deactivate-player.js"
import { ReactivatePlayer } from "./reactivate-player.js"

const ref = { groupId: "group_1", playerId: "player_1" }
const GUGA = { id: "player_1", name: "Guga" } as Player

let steps: string[]
let found: Player | null
let failure: Error | null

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
const games: Pick<PlayerGames, "statusChanged"> = {
  statusChanged: async ({ groupId, playerId, status, changedBy }) => {
    steps.push(`games ${groupId} ${playerId} ${status} by ${changedBy}`)
    if (failure) throw failure
    return true
  },
}
const openGames = {
  playersChanged: (groupId: string) => void steps.push(`tell ${groupId}`),
}
const players = {
  update: async (_ref: typeof ref, { status }: { status?: string }) => {
    steps.push(`player ${String(status)}`)
    return found && { previous: found, current: found }
  },
}

beforeEach(() => {
  steps = []
  found = GUGA
  failure = null
})

describe.each([
  ["DeactivatePlayer", DeactivatePlayer, "inactive"],
  ["ReactivatePlayer", ReactivatePlayer, "active"],
] as const)("%s (RN-034)", (_name, UseCase, status) => {
  const execute = () =>
    new UseCase(
      new ChangePlayerStatus(players, games, transactions, openGames)
    ).execute({ ...ref, changedBy: "ana" })

  it("takes the change to the games before the player, in one transaction", async () => {
    await expect(execute()).resolves.toBe(GUGA)
    expect(steps).toEqual([
      "begin",
      `games group_1 player_1 ${status} by ana`,
      `player ${status}`,
      "commit",
      "tell group_1",
    ])
  })

  it("leaves the player as it was when the games fail", async () => {
    failure = new Error("refused")

    await expect(execute()).rejects.toThrow(failure)
    expect(steps).toEqual([
      "begin",
      expect.stringMatching(/^games/),
      "rollback",
    ])
  })

  it("undoes everything when the group has no such player", async () => {
    found = null

    await expect(execute()).rejects.toThrow(NotFoundError)
    expect(steps.at(-1)).toBe("rollback")
  })
})
