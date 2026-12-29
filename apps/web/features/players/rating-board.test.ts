import { MAX_PLAYER_RATINGS, ratePlayersRequestSchema } from "@meujogo/shared"
import { expect, test } from "vitest"
import { EMPTY_BOARD, forgetSaved, ratingsToSave, receive, touch } from "./rating-board"
import { playerOf } from "./test-support"

test("splits more players than the contract takes, without losing the others", () => {
  const players = Array.from({ length: MAX_PLAYER_RATINGS + 1 }, () => playerOf({}))
  const board = players.reduce(
    (current, player) => touch(current, player.id, { ...player, skill: "high" }),
    receive(EMPTY_BOARD, players)
  )

  const first = ratingsToSave(board)
  expect(ratePlayersRequestSchema.safeParse({ ratings: first }).success).toBe(true)
  expect(first).toHaveLength(500)

  const rest = ratingsToSave(forgetSaved(board, first))
  expect(rest).toEqual([{ playerId: players[500]?.id, skill: "high", fieldPosition: "midfield", pace: "medium" }])
})

test("puts a touched player back when it returns to the list", () => {
  const [one, other] = [playerOf({ name: "Dudu" }), playerOf({ name: "Lucão" })]
  const touched = touch(receive(EMPTY_BOARD, [one, other]), one.id, { ...one, pace: "fast" })

  const without = receive(touched, [other])
  expect(without.missing).toEqual([one])
  expect(ratingsToSave(without)).toEqual([])

  const back = receive(without, [one, other])
  expect(back.missing).toEqual([])
  expect(ratingsToSave(back)).toMatchObject([{ playerId: one.id, pace: "fast" }])
})
