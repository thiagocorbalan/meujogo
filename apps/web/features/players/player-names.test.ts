import { expect, test } from "vitest"
import { matchesSearch, repeatedNames } from "./player-names"

test.each([
  ["lucao", true],
  ["LUCÃO", true],
  ["andrade", true],
  ["  lucas ", true],
  ["", true],
  ["guga", false],
])("searches %j by name and nickname, without accents or case", (search, found) => {
  expect(matchesSearch({ name: "Lucas Andrade", nickname: "Lucão" }, search)).toBe(found)
})

test("counts the names that repeat, whatever the accents and the case", () => {
  expect(repeatedNames(["Guga", "Zé", "guga", "Dudu", "Ze", "GUGA"])).toEqual([
    { name: "Guga", count: 3 },
    { name: "Zé", count: 2 },
  ])
  expect(repeatedNames(["Guga", "Dudu"])).toEqual([])
})
