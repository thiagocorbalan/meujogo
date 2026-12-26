import { expect, test } from "vitest"
import { safeNextPath } from "./safe-next-path"

test.each([
  ["/g/racha", "/g/racha"],
  ["/g/racha?tab=1", "/g/racha?tab=1"],
  ["/welcome", "/welcome"],
  ["/sign-in-help", "/sign-in-help"],
])("keeps %j, a path inside the app", (value, expected) => {
  expect(safeNextPath(value)).toBe(expected)
})

test.each([
  ["another host", "//mal.com"],
  ["a backslash host", "/\\mal.com"],
  ["a host that shows up after dot segments resolve", "/.//mal.com"],
  ["a tab that browsers drop", "/\t/mal.com"],
  ["an absolute URL", "https://mal.com"],
  ["a script", "javascript:alert(1)"],
  ["a relative path", "g/racha"],
  ["the sign-in screen", "/sign-in"],
  ["the sign-in screen with a query", "/sign-in?next=/g/racha"],
  ["the code screen", "/sign-in/code"],
  ["the sign-in screen behind dot segments", "/g/../sign-in"],
  ["an empty value", ""],
  ["a repeated parameter", ["/g/racha", "/welcome"]],
  ["a missing value", undefined],
  ["null", null],
])("refuses %s", (_, value) => {
  expect(safeNextPath(value)).toBeNull()
})
