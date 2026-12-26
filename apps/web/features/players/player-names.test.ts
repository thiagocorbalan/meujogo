import { expect, test } from "vitest"
import { initialsOf, matchesSearch, repeatedNames } from "./player-names"

test.each([
  ["Marcão", "M"],
  ["Rodrigo Ferraz", "RF"],
  ["ana maria braga", "AB"],
  ["  Zé   Roberto ", "ZR"],
  ["🇧🇷 Brasa", "B"],
  ["👨‍👩‍👧 Zé 🔥 Lima", "ZL"],
  ["(Beto) 10", "B1"],
  ["E\u0301lcio", "E\u0301"],
  ["🔥", ""],
])("takes the initials of %j", (name, initials) => {
  expect(initialsOf(name)).toBe(initials)
})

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
