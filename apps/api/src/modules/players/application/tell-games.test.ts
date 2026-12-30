import { beforeEach, describe, expect, it } from "vitest"
import type { OpenGames } from "../../../kernel/open-games.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import {
  newPlayer,
  type NewPlayer,
  type Player,
  type PlayerChanges,
} from "../domain/player.js"
import { ChangePlayerPhoto } from "./change-player-photo.js"
import { ChangePlayerStatus } from "./change-player-status.js"
import { CreatePlayer } from "./create-player.js"
import { CreatePlayersBatch } from "./create-players-batch.js"
import { DeletePlayer } from "./delete-player.js"
import { UpdateMyPlayer } from "./update-my-player.js"
import { UpdatePlayer } from "./update-player.js"

const now = () => new Date("2026-12-30T12:00:00Z")
const ref = { groupId: "racha", playerId: "guga" }

let isCommitting: boolean
let told: string[]
let guga: Player
/** Whether a game changes with the player. */
let reachesGame: boolean
let commitFails: boolean

async function commit<Result>(work: () => Promise<Result>): Promise<Result> {
  isCommitting = true
  const result = await work()
  if (commitFails) throw new Error("refused")
  isCommitting = false
  return result
}

const transactions: TransactionRunner = { run: commit }
const openGames: Pick<OpenGames, "playersChanged"> = {
  playersChanged: (groupId) => {
    if (isCommitting) throw new Error("Told before the end of the write")
    told.push(groupId)
  },
}
const games = {
  statusChanged: async () => reachesGame,
  moveToGoal: async () => reachesGame,
}
const images = {
  save: async () => "new.webp",
  delete: async () => {},
  urlOf: (key: string) => key,
}

async function change(changes: PlayerChanges) {
  const previous = guga
  guga = { ...guga, ...changes }
  return { previous, current: guga }
}

const players = {
  findInitialElo: async () => 1200,
  create: (_groupId: string, rows: readonly NewPlayer[]) =>
    commit(async () => rows.map((row) => ({ ...guga, ...row }))),
  find: async () => guga,
  /** Inside the transaction of who calls. */
  update: (_ref: object, changes: PlayerChanges) => change(changes),
  updateOwn: (_owner: object, changes: object) => commit(() => change(changes)),
  replaceAvatar: () => commit(async () => ({ previousKey: guga.avatarKey })),
  delete: () => commit(async () => ({ avatarKey: null })),
}

beforeEach(() => {
  isCommitting = false
  told = []
  reachesGame = false
  commitFails = false
  guga = {
    ...newPlayer({ name: "Guga" }, { initialElo: 1200, now: now() }),
    id: "guga",
    userId: "guga",
    avatarKey: null,
    removedAt: null,
  }
})

const editing = (changes: Parameters<UpdatePlayer["execute"]>[1]) =>
  new UpdatePlayer(players, games, transactions, openGames, now).execute(
    { ...ref, changedBy: "ana" },
    changes
  )
const deactivating = () =>
  new ChangePlayerStatus(players, games, transactions, openGames).execute({
    ...ref,
    status: "inactive",
    changedBy: "ana",
  })

const REPEATABLE: [string, () => Promise<unknown>][] = [
  ["the edit of the registration", () => editing({ type: "guest" })],
  [
    "the edit of who is behind the player",
    () =>
      new UpdateMyPlayer(players, openGames).execute(
        { groupId: "racha", userId: "guga" },
        { nickname: "Gu" }
      ),
  ],
  ["the new status", deactivating],
]

const ALWAYS_NEW: [string, () => Promise<unknown>][] = [
  [
    "a new player",
    () =>
      new CreatePlayer(players, openGames, now).execute({
        groupId: "racha",
        player: { name: "Novo" },
      }),
  ],
  [
    "a batch, once",
    () =>
      new CreatePlayersBatch(players, openGames, now).execute({
        groupId: "racha",
        names: ["Um", "Dois", "Três"],
      }),
  ],
  [
    "the photo",
    () =>
      new ChangePlayerPhoto(players, images, openGames).execute({
        ...ref,
        userId: "guga",
        role: "player",
        content: new Uint8Array([1]),
      }),
  ],
  [
    "the player who is deleted",
    () => new DeletePlayer(players, images, openGames).execute(ref),
  ],
]

describe("what the open games are told of the players", () => {
  it.each([...REPEATABLE, ...ALWAYS_NEW])(
    "tells %s when the write ends",
    async (_what, write) => {
      await write()

      expect(told).toEqual(["racha"])
    }
  )

  it.each(REPEATABLE)("does not repeat %s", async (_what, write) => {
    await write()
    told = []

    await write()

    expect(told).toEqual([])
  })

  it.each([...REPEATABLE, ...ALWAYS_NEW])(
    "does not tell %s when the write fails",
    async (_what, write) => {
      commitFails = true

      await expect(write()).rejects.toThrow("refused")

      expect(told).toEqual([])
    }
  )

  it("does not tell the rating", async () => {
    await editing({ skill: "high" })

    expect(told).toEqual([])
  })

  it.each([
    ["status", { status: "inactive" }, deactivating],
    [
      "position",
      { position: "goalkeeper" },
      () => editing({ position: "goalkeeper" }),
    ],
  ] as const)(
    "tells a game that changes even when the %s stays",
    async (_what, current, write) => {
      guga = { ...guga, ...current }
      reachesGame = true

      await write()

      expect(told).toEqual(["racha"])
    }
  )
})
