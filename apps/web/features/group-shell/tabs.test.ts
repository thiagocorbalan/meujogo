import { expect, test } from "vitest"
import { locate, tabPath } from "./tabs"

test.each([
  [[], "home", true],
  [["game"], "game", true],
  [["ranking"], "ranking", true],
  [["me"], "profile", true],
  [["manage"], "group", true],
  [["manage", "players"], "group", false],
  [["manage", "courts", "new"], "group", false],
  [["rules"], "group", false],
  [["hall-of-fame"], "ranking", false],
  [["seasons", "close"], "ranking", false],
  [["sessions", "33333333-3333-4333-8333-000000000001"], "game", true],
  [["sessions", "33333333-3333-4333-8333-000000000001", "draw"], "game", false],
  [["sessions", "new"], "game", false],
  [["simulation"], "game", false],
] as const)("%j belongs to the tab %s (root: %s)", (segments, tab, isRoot) => {
  expect(locate([...segments])).toEqual({ tab, isRoot })
})

test.each([
  ["home", "/g/racha"],
  ["game", "/g/racha/game"],
  ["ranking", "/g/racha/ranking"],
  ["group", "/g/racha/manage"],
  ["profile", "/g/racha/me"],
] as const)("opens the tab %s at %s", (tab, path) => {
  expect(tabPath("racha", tab)).toBe(path)
})
