import { act, cleanup, renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, expect, test, vi } from "vitest"
import { createQueryClient } from "../../lib/query-client"
import { InApp, SESSION } from "../group-shell/testing"
import { SLUG } from "../players/test-support"
import { refreshPlayers, usePlayersMutation } from "../players/player-queries"
import { dayRankingKey } from "../sessions/session-queries"
import { hallOfFameQuery, seasonRankingQuery } from "./season-queries"
import { openSeason, rankingOf } from "./test-support"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock("../../lib/auth-client", () => ({ authClient: auth }))

const ranking = seasonRankingQuery(SLUG, { asked: null, includeGuests: false }).queryKey

afterEach(cleanup)

function clientWithRanking() {
  const client = createQueryClient()
  client.setQueryData(ranking, { seasons: [openSeason], season: openSeason, ranking: rankingOf([]) })
  return client
}

test("a player that the group changes makes the ranking old", async () => {
  const client = clientWithRanking()
  client.setQueryData(["access"], { status: "signed_in", account: SESSION.user, groups: [] })
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  const wrapper = ({ children }: { children: ReactNode }) => <InApp client={client}>{children}</InApp>
  const { result } = renderHook(() => usePlayersMutation(SLUG, { unsaved: "", write: () => Promise.resolve() }), { wrapper })

  await act(() => result.current.mutateAsync(undefined))

  expect(client.getQueryState(ranking)?.isInvalidated).toBe(true)
})

test("a player that changes elsewhere, as in the account of the person, makes old all that shows who won", () => {
  const client = clientWithRanking()
  const others = [dayRankingKey(SLUG, "s1"), hallOfFameQuery(SLUG, null).queryKey]
  for (const queryKey of others) client.setQueryData(queryKey, {})

  refreshPlayers(client, SLUG)

  for (const queryKey of [ranking, ...others]) expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true)
})
