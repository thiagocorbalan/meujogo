import { expect, test } from "vitest"
import { compareForRating } from "./player-attributes"
import { playerOf } from "./test-support"

const RATED = "2026-12-01T12:00:00.000Z"

test("puts who is not rated first, then follows the name on the list, in Portuguese", () => {
  const players = [
    playerOf({ name: "Bia", attributesRatedAt: RATED }),
    playerOf({ name: "Zeca" }),
    playerOf({ name: "Átila", attributesRatedAt: RATED }),
    playerOf({ name: "Zé Roberto", nickname: "Beto" }),
    playerOf({ name: "Émerson" }),
    playerOf({ name: "fábio" }),
  ]

  const names = players.toSorted(compareForRating).map(({ name }) => name)
  expect(names).toEqual(["Zé Roberto", "Émerson", "fábio", "Zeca", "Átila", "Bia"])
})

test("keeps two players with the same name always in the same order", () => {
  const [one, other] = [playerOf({ name: "Dudu" }), playerOf({ name: "Dudu" })]

  expect([other, one].toSorted(compareForRating)).toEqual([one, other])
})
