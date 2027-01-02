import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, test } from "vitest"
import { matchOf, playedMatchOf, sessionOf, sessionTeamsOf } from "../../sessions/test-support"
import { TableTab } from "./table-tab"

afterEach(cleanup)

test("leads the admin to the other matches that are over, and not to the one that is open", () => {
  const match = matchOf({ status: "finished" })
  const first = playedMatchOf()
  const session = sessionOf({
    status: "in_progress",
    teams: sessionTeamsOf([], []),
    matches: [first, playedMatchOf({ id: match.id, number: match.number })],
  })
  const night = { data: { ...session, changeover: null }, error: null, refetch: () => Promise.reject(new Error("Not read")) }
  render(<TableTab slug="bolinha" role="admin" match={match} night={night} />)

  expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    `/g/bolinha/sessions/${session.id}/matches/${first.id}`,
  ])
})
