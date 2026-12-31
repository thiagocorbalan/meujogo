import { groupListSchema } from "@meujogo/shared"
import { describe, expect, test } from "vitest"
import { resolveRedirect, type Access } from "./resolve-redirect"

const PELADA_ID = "5d2c9a34-1f7b-4e58-8a46-7f0e2b9c6d22"
const { groups } = groupListSchema.parse({
  groups: [
    {
      id: "0b8f6a52-6a0e-4c0e-9d53-0d7a3a1f5b11",
      slug: "racha-do-bolinha",
      name: "Racha do Bolinha",
      role: "owner",
      emblemUrl: null,
      accentColor: null,
    },
    {
      id: PELADA_ID,
      slug: "pelada-de-quinta",
      name: "Pelada de quinta",
      role: "player",
      emblemUrl: null,
      accentColor: null,
    },
  ],
})

const signedOut: Access = { status: "signed_out" }
const account = { id: "u1", name: "Rodrigo", email: "rodrigo@email.com", image: null }
const withGroups: Access = { status: "signed_in", account, groups }
const withoutGroup: Access = { status: "signed_in", account, groups: [] }

const ROUTES = ["/", "/sign-in", "/sign-in/code", "/welcome", "/g/racha-do-bolinha"]

describe("RN-150: where each person goes", () => {
  test.each(ROUTES)("stays on %s while the access is loading or failed", (pathname) => {
    for (const status of ["loading", "error"] as const) {
      expect(resolveRedirect({ access: { status }, pathname, next: "/g/outro" })).toBeNull()
    }
  })

  test("sends a signed-out person from / to sign-in", () => {
    expect(resolveRedirect({ access: signedOut, pathname: "/", next: null })).toBe("/sign-in")
  })

  test.each(["/sign-in", "/sign-in/code"])("leaves a signed-out person on %s", (pathname) => {
    expect(resolveRedirect({ access: signedOut, pathname, next: "/g/racha" })).toBeNull()
  })

  test("sends a signed-out person to sign-in and remembers the encoded route", () => {
    expect(resolveRedirect({ access: signedOut, pathname: "/g/racha-do-bolinha", next: null })).toBe(
      "/sign-in?next=%2Fg%2Fracha-do-bolinha"
    )
  })

  describe.each(["/", "/sign-in", "/sign-in/code"])("signed in on %s", (pathname) => {
    test("goes to the safe next path", () => {
      expect(resolveRedirect({ access: withGroups, pathname, next: "/g/pelada-de-quinta?tab=1" })).toBe(
        "/g/pelada-de-quinta?tab=1"
      )
    })

    test("goes to the first of several groups without a next path", () => {
      expect(resolveRedirect({ access: withGroups, pathname, next: null })).toBe("/g/racha-do-bolinha")
    })

    test("goes to welcome without a group", () => {
      expect(resolveRedirect({ access: withoutGroup, pathname, next: null })).toBe("/welcome")
    })

    test("ignores an external next path", () => {
      expect(resolveRedirect({ access: withGroups, pathname, next: "//mal.com" })).toBe("/g/racha-do-bolinha")
    })
  })

  test("remembers the whole query of the route", () => {
    expect(
      resolveRedirect({ access: signedOut, pathname: "/g/racha/manage/players/new", search: "?batch", next: null })
    ).toBe("/sign-in?next=%2Fg%2Fracha%2Fmanage%2Fplayers%2Fnew%3Fbatch")
  })

  test("does not turn the home page into a destination because of its query", () => {
    expect(resolveRedirect({ access: signedOut, pathname: "/", search: "?utm=1", next: null })).toBe("/sign-in")
  })

  describe("with a last used group", () => {
    test.each(["/", "/sign-in", "/sign-in/code", "/welcome"])("opens it from %s", (pathname) => {
      expect(resolveRedirect({ access: withGroups, pathname, next: null, lastGroup: PELADA_ID })).toBe(
        "/g/pelada-de-quinta"
      )
    })

    test("opens the first group when the last one left the list", () => {
      expect(resolveRedirect({ access: withGroups, pathname: "/", next: null, lastGroup: "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f" })).toBe(
        "/g/racha-do-bolinha"
      )
    })

    test("prefers the next path", () => {
      expect(
        resolveRedirect({ access: withGroups, pathname: "/sign-in", next: "/account", lastGroup: PELADA_ID })
      ).toBe("/account")
    })

    test("still sends a person without a group to welcome", () => {
      expect(resolveRedirect({ access: withoutGroup, pathname: "/", next: null, lastGroup: groups[0]!.id })).toBe(
        "/welcome"
      )
    })
  })

  test("sends a person with a group from welcome to the group", () => {
    expect(resolveRedirect({ access: withGroups, pathname: "/welcome", next: null })).toBe("/g/racha-do-bolinha")
  })

  test("leaves a person without a group on welcome", () => {
    expect(resolveRedirect({ access: withoutGroup, pathname: "/welcome", next: null })).toBeNull()
  })

  test("opens the account for a person without a group", () => {
    expect(resolveRedirect({ access: withoutGroup, pathname: "/account", next: null })).toBeNull()
  })

  test("sends a person without a group from a group to welcome", () => {
    expect(resolveRedirect({ access: withoutGroup, pathname: "/g/racha-do-bolinha", next: null })).toBe("/welcome")
  })

  test("leaves a person with a group on any group route", () => {
    expect(resolveRedirect({ access: withGroups, pathname: "/g/de-outra-pessoa", next: null })).toBeNull()
  })

  describe("with an invite", () => {
    test("a signed-out person signs in and comes back to it", () => {
      expect(resolveRedirect({ access: signedOut, pathname: "/invite/abc", next: null })).toBe("/sign-in?invite=abc")
    })

    test.each([
      ["without a group", withoutGroup],
      ["with another group", withGroups],
    ])("a person %s stays on it", (_, access) => {
      expect(resolveRedirect({ access, pathname: "/invite/abc", next: null, lastGroup: PELADA_ID })).toBeNull()
      expect(resolveRedirect({ access, pathname: "/sign-in", next: "/invite/abc", lastGroup: PELADA_ID })).toBe("/invite/abc")
    })
  })
})
