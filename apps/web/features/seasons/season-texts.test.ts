import { expect, test } from "vitest"
import { movingSessionsText, seasonInText } from "./season-texts"

test.each([
  ["2026", "temporada 2026"],
  ["Temporada de Verão", "Temporada de Verão"],
])("a season named %j is called %j inside a sentence", (name, text) => {
  expect(seasonInText(name)).toBe(text)
})

test.each([
  [0, null],
  [1, "1 jogo marcado passa para a próxima temporada."],
  [3, "3 jogos marcados passam para a próxima temporada."],
])("with %i games that go to the next season, says %j", (count, text) => {
  expect(movingSessionsText(count)).toBe(text)
})
