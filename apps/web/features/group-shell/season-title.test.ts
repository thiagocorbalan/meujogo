import { expect, test } from "vitest"
import { seasonTitle } from "./season-title"

test.each([
  ["2026", "Temporada 2026"],
  ["Verão", "Temporada Verão"],
  ["Temporada 2026", "Temporada 2026"],
  ["temporada de inverno", "temporada de inverno"],
  ["TEMPORADA 3", "TEMPORADA 3"],
  ["Segunda temporada", "Temporada Segunda temporada"],
])("names the season %j as %j", (name, title) => {
  expect(seasonTitle(name)).toBe(title)
})
