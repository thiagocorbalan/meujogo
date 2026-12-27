import { describe, expect, test } from "vitest"
import { safeNextPath, signInDestination, withNext } from "./safe-next-path"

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

describe("an invite", () => {
  const TOKEN = "k3VtQm8ZxR0aYpL6wNfJ2sHcTbE9uGdXoI1vKqWzM4A"

  test("comes before the next path", () => {
    expect(signInDestination({ invite: TOKEN, next: "/g/racha" })).toBe(`/invite/${TOKEN}`)
    expect(signInDestination({ next: "/g/racha" })).toBe("/g/racha")
    expect(signInDestination({})).toBeNull()
  })

  test.each(["//mal.com", "https://mal.com", "../sign-in", "\\mal.com", "a?next=//mal.com"])("made of %j stays in the app", (invite) => {
    expect(signInDestination({ invite })).toBe(`/invite/${encodeURIComponent(invite)}`)
  })

  test.each([["", null], [["a", "b"], null]])("that is %j is ignored", (invite, destination) => {
    expect(signInDestination({ invite })).toBe(destination)
  })

  test("has its own parameter along the sign-in, and starts over from the rules", () => {
    expect(withNext("/sign-in", `/invite/${TOKEN}`)).toBe(`/sign-in?invite=${TOKEN}`)
    expect(withNext("/sign-in/code", `/invite/${TOKEN}/rules`)).toBe(`/sign-in/code?invite=${TOKEN}`)
    expect(withNext("/sign-in", `/invite/${TOKEN}?utm=1`)).toBe(`/sign-in?invite=${TOKEN}`)
  })

  test("goes back to the wait for the answer, which does not need the link", () => {
    expect(withNext("/sign-in", `/invite/${TOKEN}/pending?group=1`)).toBe(
      `/sign-in?next=%2Finvite%2F${TOKEN}%2Fpending%3Fgroup%3D1`
    )
  })
})
