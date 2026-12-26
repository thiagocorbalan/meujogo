import { expect, test } from "vitest"
import { initialsOf } from "./initials.ts"

test.each([
  ["Rodrigo Ferraz", "RF"],
  ["Racha do Bolinha", "RB"],
  ["Igor", "I"],
  ["ana de souza", "AS"],
  ["  Zé  da  Silva ", "ZS"],
  ["Pelada 2 de Julho", "PJ"],
  ["𝒜lex", "𝒜"],
  ["Marcão", "M"],
  ["ana maria braga", "AB"],
  ["🇧🇷 Brasa", "B"],
  ["👨‍👩‍👧 Zé 🔥 Lima", "ZL"],
  ["(Beto) 10", "B1"],
  ["E\u0301lcio", "E\u0301"],
  ["🔥", ""],
  ["...", ""],
  ["", ""],
])("abbreviates %j to %j", (name, expected) => {
  expect(initialsOf(name)).toBe(expected)
})
