import { describe, expect, it } from "vitest"
import { numbersOf, titlesOf } from "./testing/night.ts"

describe("nightTitles RN-226: the unbeaten", () => {
  const won = (playerId: string) => numbersOf(playerId, { wins: 4 })
  const drew = (playerId: string) => numbersOf(playerId, { draws: 4 })
  const lost = (playerId: string) => numbersOf(playerId, { wins: 3, losses: 1 })

  /** The nights of Ana, from the oldest to this one. */
  it.each([
    ["a first night has no title", [[won("ana")]], []],
    ["the second in a row has", [[won("ana")], [won("ana")]], ["ana 2"]],
    [
      "the third has it again",
      [[won("ana")], [won("ana")], [won("ana")]],
      ["ana 3"],
    ],
    ["a draw does not break it", [[drew("ana")], [drew("ana")]], ["ana 2"]],
    [
      "a night without playing neither counts nor breaks it",
      [[won("ana")], [lost("bia")], [], [won("ana")]],
      ["ana 2"],
    ],
    [
      "a single defeat in this night breaks it",
      [[won("ana")], [won("ana")], [lost("ana")]],
      [],
    ],
    [
      "a defeat in the middle starts again from one",
      [[won("ana")], [won("ana")], [lost("ana")], [won("ana")]],
      [],
    ],
    [
      "and counts only what came after it",
      [[won("ana")], [lost("ana")], [won("ana")], [drew("ana")]],
      ["ana 2"],
    ],
    [
      "who did not play in this night does not have it",
      [[won("ana")], [won("ana")], [won("bia")]],
      [],
    ],
    [
      "everyone who gets there has it, each with a number",
      [
        [won("bia")],
        [won("ana"), won("bia"), won("caio")],
        [won("caio"), won("bia"), won("ana"), won("duda")],
      ],
      ["ana 2, bia 3, caio 2"],
    ],
  ])("%s", (_case, nights, winners) => {
    const [stats = [], ...previousNights] = nights.toReversed()

    expect(titlesOf({ stats, previousNights })).toEqual(
      winners.map((list) => `unbeaten: ${list}`)
    )
  })

  it("refuses the same player twice in a night", () => {
    const previousNights = [[won("ana"), lost("ana")]]

    expect(() => titlesOf({ previousNights })).toThrow(
      "duplicate id in previousNights: ana"
    )
  })
})
