import { afterEach, expect, test, vi } from "vitest"
import { createQueryClient } from "../../lib/query-client"
import { SLUG } from "../players/test-support"
import { closed, CLOSING_ROUTES } from "../sessions/closing-test-support"
import { session } from "../sessions/next-match-test-support"
import { sessionQuery, timedSessionSchema } from "../sessions/session-queries"
import { seasonRankingQuery, seasonsQuery } from "./season-queries"
import { openSeason, rankingOf, stubSeasons } from "./test-support"

afterEach(() => {
  vi.unstubAllGlobals()
})

test("a session that closes makes the ranking and the seasons old", async () => {
  stubSeasons({
    [CLOSING_ROUTES.session]: () => Response.json(closed),
  })
  const client = createQueryClient()
  const ranking = seasonRankingQuery(SLUG, { asked: null, includeGuests: false }).queryKey
  const seasons = seasonsQuery(SLUG).queryKey
  client.setQueryData(ranking, { seasons: [openSeason], season: openSeason, ranking: rankingOf([]) })
  client.setQueryData(seasons, [openSeason])
  client.setQueryData(sessionQuery(SLUG, session.id).queryKey, timedSessionSchema.parse(session))

  await client.fetchQuery({ ...sessionQuery(SLUG, session.id), staleTime: 0 })

  expect(client.getQueryState(ranking)?.isInvalidated).toBe(true)
  expect(client.getQueryState(seasons)?.isInvalidated).toBe(true)
})
