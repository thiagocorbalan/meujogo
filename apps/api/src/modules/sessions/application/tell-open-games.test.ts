import { beforeEach, describe, expect, it } from "vitest"
import type { SessionChange } from "../../../kernel/live-updates.js"
import type { OpenGame } from "./ports/open-games-reader.js"
import { TellOpenGames } from "./tell-open-games.js"

const GAMES: Record<string, OpenGame[]> = {
  racha: [
    { id: "preparing", status: "preparing", venueId: "arena" },
    { id: "drawn", status: "drawn", venueId: "arena" },
    { id: "in_progress", status: "in_progress", venueId: "arena" },
    { id: "elsewhere", status: "drawn", venueId: "beach" },
  ],
  other: [{ id: "of_other", status: "drawn", venueId: "arena" }],
}

let effects: (() => void)[]
let published: SessionChange[]
let failures: unknown[]
let read: (groupId: string) => Promise<OpenGame[]>
let games: TellOpenGames

beforeEach(() => {
  effects = []
  published = []
  failures = []
  read = async (groupId) => GAMES[groupId] ?? []
  games = new TellOpenGames(
    { afterCommit: (effect) => effects.push(effect) },
    { listOpen: (groupId) => read(groupId) },
    { publish: (change) => published.push(change) },
    (error) => failures.push(error)
  )
})

async function commit() {
  for (const effect of effects.splice(0)) effect()
  await new Promise((resolve) => setImmediate(resolve))
}

const told = () =>
  published.map(({ sessionId, changes }) => [sessionId, changes])

describe("TellOpenGames", () => {
  it("tells each open game of the group, once, what shows its players", async () => {
    games.playersChanged("racha")
    await commit()

    expect(told()).toEqual([
      ["preparing", ["attendance"]],
      ["drawn", ["attendance", "teams"]],
      ["in_progress", ["attendance", "teams", "match"]],
      ["elsewhere", ["attendance", "teams"]],
    ])
    expect(new Set(published.map(({ groupId }) => groupId))).toEqual(
      new Set(["racha"])
    )
  })

  it("tells only the games of the venue that changed", async () => {
    games.venueChanged({ groupId: "racha", venueId: "arena" })
    await commit()

    expect(told()).toEqual([
      ["preparing", ["session"]],
      ["drawn", ["session", "teams"]],
      ["in_progress", ["session"]],
    ])
  })

  it("reads the games only after the commit", async () => {
    let reads = 0
    read = async () => {
      reads += 1
      return []
    }

    games.playersChanged("racha")
    expect(reads).toBe(0)

    await commit()
    expect(reads).toBe(1)
  })

  it("reports a failure to read, and keeps it from who wrote", async () => {
    const failure = new Error("refused")
    read = () => Promise.reject(failure)

    games.playersChanged("racha")
    await commit()

    expect(failures).toEqual([failure])
    expect(published).toEqual([])
  })

  it("reports a transaction that is over, and keeps it from who wrote", () => {
    const failure = new Error("The transaction is over")
    const late = new TellOpenGames(
      {
        afterCommit: () => {
          throw failure
        },
      },
      { listOpen: read },
      { publish: (change) => published.push(change) },
      (error) => failures.push(error)
    )

    late.playersChanged("racha")

    expect(failures).toEqual([failure])
  })
})
