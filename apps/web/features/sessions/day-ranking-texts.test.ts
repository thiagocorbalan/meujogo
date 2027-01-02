import { expect, test } from "vitest"
import { matchesText, penaltiesText, scorerText } from "./day-ranking-texts"

test.each([
  [{ matches: 4, wins: 2 }, "4 jogos · 2 vitórias"],
  [{ matches: 1, wins: 1 }, "1 jogo · 1 vitória"],
  [{ matches: 3, wins: 0 }, "3 jogos · 0 vitórias"],
])("what unties the ones with the same number: %j", (numbers, text) => {
  expect(matchesText(numbers)).toBe(text)
})

test("the goals of penalty are told only when there are some", () => {
  expect(scorerText({ matches: 4, wins: 2, penaltyGoals: 0 })).toBe("4 jogos · 2 vitórias")
  expect(scorerText({ matches: 4, wins: 2, penaltyGoals: 1 })).toBe("4 jogos · 2 vitórias · 1 de pênalti")
})

test.each([
  ["who took them", { taken: 2, scored: 1, saved: 0 }, "2 cobrados · 1 convertido"],
  ["who missed the only one", { taken: 1, scored: 0, saved: 0 }, "1 cobrado · 0 convertidos"],
  ["the goalkeeper", { taken: 0, scored: 0, saved: 2 }, "2 defendidos"],
  ["who did both", { taken: 1, scored: 1, saved: 1 }, "1 cobrado · 1 convertido · 1 defendido"],
])("the penalties of %s", (_, penalties, text) => {
  expect(penaltiesText(penalties)).toBe(text)
})
