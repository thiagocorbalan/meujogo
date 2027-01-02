import type { PlayerIdentity, Season, SeasonClosingPreview, SeasonRanking, SeasonStanding } from "@meujogo/shared"
import { fireEvent, screen } from "@testing-library/react"
import { vi } from "vitest"
import { groupDetail } from "../group-shell/testing"
import { SLUG, stubApi } from "../players/test-support"
import { identityOf } from "../sessions/test-support"

export const SEASONS_PATH = `/groups/${SLUG}/seasons`

/** The one that `groupDetail` has. */
export const OPEN_ID = "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f"
export const CLOSED_ID = "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e60"
const NEXT_ID = "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e61"

export const openSeason: Season = {
  id: OPEN_ID,
  name: "2026",
  startsOn: "2026-01-06",
  endsOn: null,
  status: "open",
  closedSessions: 31,
}

export const closedSeason: Season = {
  id: CLOSED_ID,
  name: "2025",
  startsOn: "2025-02-04",
  endsOn: "2026-01-06",
  status: "closed",
  closedSessions: 1,
}

export const nextSeason = (name: string): Season => ({
  ...openSeason,
  id: NEXT_ID,
  name,
  startsOn: "2027-01-02",
  closedSessions: 0,
})

export function standingOf(name: string, fields: Partial<SeasonStanding> = {}, player: Partial<PlayerIdentity> = {}): SeasonStanding {
  return {
    position: 1,
    player: identityOf(name, player),
    points: 31,
    matches: 18,
    wins: 9,
    draws: 4,
    losses: 5,
    pointsRate: 0.574,
    goals: 12,
    ...fields,
  }
}

export const rankingOf = (standings: SeasonStanding[], champions: string[] | null = null): SeasonRanking => ({
  standings,
  champions,
})

export function previewOf(fields: Partial<SeasonClosingPreview> = {}): SeasonClosingPreview {
  return {
    champions: [standingOf("Ana")],
    topScorers: [{ player: identityOf("Caio"), goals: 20 }],
    sessions: 31,
    matches: 124,
    goals: 410,
    movingSessions: 0,
    suggestedName: "2027",
    blockedBy: null,
    ...fields,
  }
}

export const SEASON_ROUTES = {
  list: `GET ${SEASONS_PATH}`,
  ranking: `GET ${SEASONS_PATH}/${OPEN_ID}/ranking`,
  closedRanking: `GET ${SEASONS_PATH}/${CLOSED_ID}/ranking`,
  preview: `GET ${SEASONS_PATH}/${OPEN_ID}/closing-preview`,
  close: `POST ${SEASONS_PATH}/${OPEN_ID}/close`,
} as const

export const offline = () => Promise.reject(new TypeError("Failed to fetch"))

type Handlers = Parameters<typeof stubApi>[0]

/** As `stubApi`, with the query of each call, and a group whose season can change. */
export function stubSeasons(handlers: Handlers) {
  const api = stubApi(handlers)
  const answer = fetch
  const state = { season: { id: openSeason.id, name: openSeason.name, startsOn: openSeason.startsOn }, query: "" }
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    const { pathname, search } = new URL(url)
    state.query = search
    if (pathname === `/groups/${SLUG}`) return Promise.resolve(Response.json({ ...groupDetail(SLUG, ""), season: state.season }))
    return answer(url, init)
  })
  return { ...api, state }
}

export async function chooseSeason(name: string) {
  fireEvent.click(screen.getByRole("combobox", { name: "Temporada" }))
  const option = await screen.findByRole("option", { name })
  // Base UI ignores a click that did not start on the option.
  fireEvent.pointerDown(option)
  fireEvent.click(option)
}
