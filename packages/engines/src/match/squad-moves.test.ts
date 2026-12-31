import { describe, expect, it } from "vitest"
import { squadMovesOf } from "./squad-moves.ts"
import type { PlayerOrigin } from "./squad.ts"

const QUEUE = { from: "queue" } as const
const GROUP = { from: "group" } as const
const WAITING = { from: "team", teamId: "C" } as const

const movesOf = (
  kind: "temporary" | "permanent" | "injury",
  origin: PlayerOrigin | null,
  ownTeamId: string | null = "A"
) =>
  squadMovesOf({
    kind,
    teamId: "A",
    leaving: { playerId: "bia", teamId: ownTeamId },
    entering: origin && { playerId: "gil", origin },
  })

const JOINS = { playerId: "gil", to: "team", teamId: "A" }
const WAITS = { playerId: "gil", to: "queue" }
const INJURED = { playerId: "bia", to: "injured" }

describe("squadMovesOf", () => {
  it.each([
    ["the queue", QUEUE, []],
    ["a waiting team", WAITING, []],
    ["the group, who then waits", GROUP, [WAITS]],
  ])(
    "keeps the teams in a temporary change from %s",
    (_from, origin, moves) => {
      expect(movesOf("temporary", origin)).toEqual(moves)
    }
  )

  it.each([
    ["the queue", QUEUE, { playerId: "bia", to: "queue" }],
    ["the group", GROUP, { playerId: "bia", to: "queue" }],
    ["a waiting team", WAITING, { playerId: "bia", to: "team", teamId: "C" }],
  ])("exchanges the places for good with %s", (_from, origin, departure) => {
    expect(movesOf("permanent", origin)).toEqual([JOINS, departure])
  })

  it.each([QUEUE, GROUP, WAITING])(
    "gives the place of who got injured to who comes from $from",
    (origin) => {
      expect(movesOf("injury", origin)).toEqual([JOINS, INJURED])
    }
  )

  it.each([
    ["temporary", []],
    ["injury", [INJURED]],
  ] as const)(
    "moves nobody of the team for who comes back to it (%s)",
    (kind, moves) => {
      const origin = { from: "team_on_field", teamId: "A" } as const
      expect(movesOf(kind, origin)).toEqual(moves)
      expect(movesOf(kind, origin, null)).toEqual(moves)
    }
  )

  it("leaves the place open when nobody comes in", () => {
    expect(movesOf("injury", null)).toEqual([INJURED])
  })

  it.each([
    [QUEUE, [INJURED]],
    [GROUP, [WAITS, INJURED]],
  ])(
    "does not give away the place that a guest had from %j",
    (origin, moves) => {
      expect(movesOf("injury", origin, null)).toEqual(moves)
    }
  )
})
