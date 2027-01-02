import { focusManager } from "@tanstack/react-query"
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../features/group-shell/testing"
import { startAt, useSearchParams } from "../../../../../../features/navigation/address-testing"
import { renderInGroup, SLUG } from "../../../../../../features/players/test-support"
import {
  CLOSED_ID,
  closedSeason,
  nextSeason,
  offline,
  openSeason,
  rankingOf,
  SEASON_ROUTES as ROUTES,
  SEASONS_PATH,
  standingOf,
  stubSeasons,
} from "../../../../../../features/seasons/test-support"
import { button, pass } from "../../../../../../features/sessions/next-match-test-support"
import Page from "./page"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "racha-do-bolinha" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSelectedLayoutSegments: () => ["ranking"],
  useSearchParams: () => useSearchParams(),
}))
vi.mock("../../../../../../lib/auth-client", () => ({ authClient: auth }))

const PATH = `/g/${SLUG}/ranking`
const STALE = "Não deu para atualizar."
const MINUTE = 60_000
/** The query tries once more by itself, a second later. */
const FAILED = 2_000
const [ana, caio, duda, enzo] = ["Ana", "Caio", "Duda", "Enzo"].map((name) => standingOf(name)) as [Row, Row, Row, Row]
type Row = ReturnType<typeof standingOf>

beforeEach(() => {
  vi.useFakeTimers()
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  startAt(PATH)
})

afterEach(() => {
  cleanup()
  focusManager.setFocused(undefined)
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function open(handlers: Parameters<typeof stubSeasons>[0] = {}) {
  const api = stubSeasons({
    [ROUTES.list]: () => Response.json({ seasons: [openSeason, closedSeason] }),
    [ROUTES.ranking]: () => Response.json(rankingOf([ana, caio])),
    [ROUTES.closedRanking]: () => Response.json(rankingOf([duda], [duda.player.id])),
    ...handlers,
  })
  renderInGroup(<Page />, "player")
  await pass(50)
  return api
}

const names = () =>
  within(screen.getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent.match(/Ana|Caio|Duda|Enzo/)?.[0])

describe("with the tab open", () => {
  test("the ranking of the open season is read again every minute, with the filter and the focus where they were", async () => {
    const { handlers, state } = await open()
    const filter = screen.getByRole("switch", { name: "Incluir convidados" })
    fireEvent.click(filter)
    await pass(50)
    filter.focus()
    const shown = screen.getByRole("table")

    handlers[ROUTES.list] = () => Response.json({ seasons: [{ ...openSeason, closedSessions: 32 }, closedSeason] })
    handlers[ROUTES.ranking] = async () => {
      expect(state.query).toBe("?includeGuests=true")
      await new Promise((resolve) => setTimeout(resolve, 1_000))
      return Response.json(rankingOf([enzo, ana]))
    }
    await pass(MINUTE)
    expect(names()).toEqual(["Ana", "Caio"])
    expect(screen.queryByRole("status", { name: "Carregando a classificação" })).toBeNull()

    await pass(1_000)
    expect(names()).toEqual(["Enzo", "Ana"])
    expect(screen.getByText("32 sessões")).toBeDefined()
    expect(screen.getByRole("table")).toBe(shown)
    expect(filter.getAttribute("aria-checked")).toBe("true")
    expect(document.activeElement).toBe(filter)
  })

  test("a closed season is not read again", async () => {
    window.history.replaceState(null, "", `${PATH}?season=${CLOSED_ID}`)
    const { reads } = await open()
    const before = reads().length

    await pass(3 * MINUTE)
    expect(names()).toEqual(["Duda"])
    expect(reads()).toHaveLength(before)
  })

  test("nothing is read while another tab is in front", async () => {
    const { reads } = await open()
    const before = reads().length

    act(() => focusManager.setFocused(false))
    await pass(3 * MINUTE)
    expect(reads()).toHaveLength(before)
  })

  test("a season that somebody else closes gives its place to the next one, also in the header", async () => {
    const { handlers, state } = await open()
    const next = nextSeason("2027")
    state.season = { id: next.id, name: next.name, startsOn: next.startsOn }
    handlers[ROUTES.list] = () =>
      Response.json({ seasons: [next, { ...openSeason, status: "closed", endsOn: next.startsOn }, closedSeason] })
    handlers[`GET ${SEASONS_PATH}/${next.id}/ranking`] = () => Response.json(rankingOf([]))

    await pass(MINUTE + 50)
    expect(screen.getByRole("heading", { name: "Nenhum jogo nesta temporada ainda." })).toBeDefined()
    expect(screen.getByRole("combobox", { name: "Temporada" }).textContent).toBe("Temporada 2027")
    expect(screen.queryByText("Temporada 2026")).toBeNull()
  })

  test("a filter that comes back does not bring back the season that closed", async () => {
    const { handlers, state } = await open()
    const filter = screen.getByRole("switch", { name: "Incluir convidados" })
    fireEvent.click(filter)
    await pass(50)
    const next = nextSeason("2027")
    state.season = { id: next.id, name: next.name, startsOn: next.startsOn }
    handlers[ROUTES.list] = () =>
      Response.json({ seasons: [next, { ...openSeason, status: "closed", endsOn: next.startsOn }, closedSeason] })
    handlers[`GET ${SEASONS_PATH}/${next.id}/ranking`] = () => Response.json(rankingOf([]))
    await pass(MINUTE + 50)

    fireEvent.click(filter)
    expect(screen.getByRole("combobox", { name: "Temporada" }).textContent).toBe("Temporada 2027")
    expect(screen.queryByRole("table")).toBeNull()
  })

  test("a failure keeps the table and says that it is old, until a read works", async () => {
    const { handlers } = await open()
    handlers[ROUTES.ranking] = offline
    await pass(MINUTE + FAILED)
    expect(screen.getByText(STALE)).toBeDefined()
    expect(names()).toEqual(["Ana", "Caio"])

    handlers[ROUTES.ranking] = () => Response.json(rankingOf([duda]))
    await pass(MINUTE)
    expect(screen.queryByText(STALE)).toBeNull()
    expect(names()).toEqual(["Duda"])
  })
})

describe("the total of sessions and the table", () => {
  /** What the API has after somebody else closes the 32nd session. */
  function closeSession(handlers: Parameters<typeof stubSeasons>[0]) {
    handlers[ROUTES.list] = () => Response.json({ seasons: [{ ...openSeason, closedSessions: 32 }, closedSeason] })
    handlers[ROUTES.ranking] = () => Response.json(rankingOf([enzo, ana]))
  }
  const shown = () => [screen.getByText(/ sessões$/).textContent, ...names()]
  const BEFORE = ["31 sessões", "Ana", "Caio"]
  const AFTER = ["32 sessões", "Enzo", "Ana"]
  const toggleGuests = () => fireEvent.click(screen.getByRole("switch", { name: "Incluir convidados" }))

  test("come together when the filter changes, and a minute after it", async () => {
    const { handlers, reads } = await open()
    const calls = () => reads().map(({ route }) => route)
    const ROUND = [ROUTES.list, ROUTES.ranking]
    const atOpening = calls().length
    await pass(25_000)
    toggleGuests()
    await pass(50)
    expect(shown()).toEqual(BEFORE)
    expect(calls().slice(atOpening)).toEqual(ROUND)

    await pass(10_000)
    closeSession(handlers)
    await pass(MINUTE - 10_100)
    expect(shown()).toEqual(BEFORE)
    expect(calls().slice(atOpening)).toEqual(ROUND)

    await pass(200)
    expect(shown()).toEqual(AFTER)
    expect(calls().slice(atOpening)).toEqual([...ROUND, ...ROUND])

    await pass(2 * MINUTE)
    expect(calls().slice(atOpening)).toEqual([...ROUND, ...ROUND, ...ROUND, ...ROUND])
  })

  test("come together when the filter goes on, off and on again within the minute", async () => {
    const { handlers, reads } = await open()
    toggleGuests()
    await pass(50)
    closeSession(handlers)
    const before = reads().length

    const toggleAgain = async () => {
      await pass(5_000)
      toggleGuests()
      expect(shown()).toEqual(BEFORE)
      await pass(50)
      expect(shown()).toEqual(AFTER)
    }
    await toggleAgain()
    await toggleAgain()
    expect(reads()).toHaveLength(before + 4)
  })

  test("stay those of the last whole round when only one of the two can be read", async () => {
    const { handlers } = await open()
    closeSession(handlers)
    const readRanking = handlers[ROUTES.ranking]
    handlers[ROUTES.ranking] = offline
    await pass(MINUTE + FAILED)
    expect(screen.getByText(STALE)).toBeDefined()
    expect(shown()).toEqual(BEFORE)

    handlers[ROUTES.ranking] = readRanking
    await pass(MINUTE)
    expect(screen.queryByText(STALE)).toBeNull()
    expect(shown()).toEqual(AFTER)
  })

  test("come together when the person comes back to the window", async () => {
    const { handlers, reads } = await open()
    act(() => focusManager.setFocused(false))
    await pass(3 * MINUTE)
    closeSession(handlers)
    const before = reads().length

    act(() => focusManager.setFocused(true))
    await pass(50)
    expect(shown()).toEqual(AFTER)
    const calls = reads().slice(before).map(({ route }) => route)
    expect(calls.filter((route) => route.includes("/seasons"))).toEqual([ROUTES.list, ROUTES.ranking])
  })

  test("come together when the season is chosen again", async () => {
    const { handlers } = await open()
    act(() => window.history.replaceState(null, "", `${PATH}?season=${CLOSED_ID}`))
    await pass(50)
    expect(names()).toEqual(["Duda"])
    closeSession(handlers)

    act(() => window.history.replaceState(null, "", PATH))
    await pass(50)
    expect(shown()).toEqual(AFTER)
  })
})

describe("without internet", () => {
  test("a first read says so, and can be tried again", async () => {
    const { handlers } = await open({ [ROUTES.list]: offline })
    await pass(FAILED)
    expect(screen.getByText("Sem conexão. Tenta de novo em instantes.")).toBeDefined()

    handlers[ROUTES.list] = () => Response.json({ seasons: [openSeason] })
    handlers["GET /groups"] = offline
    fireEvent.click(button("Tentar de novo"))
    await pass(50)
    expect(names()).toEqual(["Ana", "Caio"])
  })

  test("the ranking that could not be read again can be asked for at once", async () => {
    const { handlers } = await open()
    handlers[ROUTES.ranking] = offline
    handlers["GET /groups"] = offline
    await pass(MINUTE + FAILED)

    handlers[ROUTES.ranking] = () => Response.json(rankingOf([duda]))
    fireEvent.click(button("Tentar de novo"))
    await pass(50)
    expect(screen.queryByText(STALE)).toBeNull()
    expect(names()).toEqual(["Duda"])
  })

  test("a ranking that was never read waits for the person, and does not blink by itself", async () => {
    const { reads } = await open({ [ROUTES.ranking]: offline })
    await pass(FAILED)
    const retry = button("Tentar de novo")
    const asked = () => reads().filter(({ route }) => route === ROUTES.ranking).length
    const before = asked()

    await pass(2 * MINUTE)
    expect(asked()).toBe(before)
    expect(button("Tentar de novo")).toBe(retry)
  })
})
