import type { GroupRole, SessionMatch } from "@meujogo/shared"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, test } from "vitest"
import { NightMatches } from "./night"
import { playedMatchOf, sessionTeamsOf } from "./test-support"

afterEach(cleanup)

const FIRST = playedMatchOf()
const SECOND = playedMatchOf({ id: "77777777-7777-4777-8777-000000000002", number: 2, score: { a: 2, b: 0 } })
const pathOf = ({ id }: SessionMatch) => `/g/bolinha/sessions/s1/matches/${id}`

function show(role: GroupRole, last: Partial<SessionMatch> = {}, openMatchId?: string) {
  render(
    <NightMatches
      slug="bolinha"
      role={role}
      id="s1"
      teams={sessionTeamsOf([], [])}
      matches={[FIRST, { ...SECOND, ...last }]}
      plannedMatches={3}
      openMatchId={openMatchId}
    />
  )
  return screen.queryAllByRole("link").map((link) => link.getAttribute("href"))
}

test.each(["owner", "admin"] as const)("the %s opens each match that is over", (role) => {
  expect(show(role)).toEqual([pathOf(FIRST), pathOf(SECOND)])
})

test.each(["moderator", "player"] as const)("the %s only reads the list", (role) => {
  expect(show(role)).toEqual([])
  expect(screen.getAllByRole("listitem")).toHaveLength(3)
})

test.each(["in_progress", "awaiting_tiebreak"] as const)("one that is %s is not opened from here", (status) => {
  expect(show("admin", { status })).toEqual([pathOf(FIRST)])
})

test("the match that is open does not lead to itself", () => {
  expect(show("admin", {}, SECOND.id)).toEqual([pathOf(FIRST)])
})
