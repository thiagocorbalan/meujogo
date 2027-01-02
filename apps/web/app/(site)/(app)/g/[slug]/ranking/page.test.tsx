import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import type { GroupRole, SeasonRanking } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../features/group-shell/testing"
import { startAt, useSearchParams } from "../../../../../../features/navigation/address-testing"
import { renderInGroup, SLUG } from "../../../../../../features/players/test-support"
import { seasonsKey } from "../../../../../../features/seasons/season-queries"
import {
  CLOSED_ID,
  closedSeason,
  offline,
  openSeason,
  rankingOf,
  SEASON_ROUTES as ROUTES,
  standingOf,
  stubSeasons,
} from "../../../../../../features/seasons/test-support"
import Page from "./page"

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "racha-do-bolinha" }),
  useRouter: () => router,
  useSelectedLayoutSegments: () => ["ranking"],
  useSearchParams: () => useSearchParams(),
}))
vi.mock("../../../../../../lib/auth-client", () => ({ authClient: auth }))

const PATH = `/g/${SLUG}/ranking`
const EMPTY = "Nenhum jogo nesta temporada ainda."
const CLOSE = "Encerrar a temporada"
const STALE = "Não deu para atualizar."
const ana = standingOf("Ana")
const caio = standingOf("Caio", { position: 2, points: 20 }, { isMe: true })
const duda = standingOf("Duda", { position: 2, points: 20 })
const guest = standingOf("Enzo", { points: 40 }, { type: "guest" })
const current = rankingOf([ana, caio, duda])
const last = rankingOf([duda, ana], [duda.player.id])

beforeEach(() => {
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  startAt(PATH)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

type Opening = { role?: GroupRole; handlers?: Parameters<typeof stubSeasons>[0] }

function open({ role = "player", handlers = {} }: Opening = {}) {
  const api = stubSeasons({
    [ROUTES.list]: () => Response.json({ seasons: [openSeason, closedSeason] }),
    [ROUTES.ranking]: () =>
      Response.json(api.state.query === "?includeGuests=true" ? rankingOf([guest, ...current.standings]) : current),
    [ROUTES.closedRanking]: () => Response.json(last),
    ...handlers,
  })
  return { ...api, queryClient: renderInGroup(<Page />, role) }
}

const table = (name: string) => screen.findByRole("table", { name })
const openTable = () => table("Classificação da temporada 2026")
const closedTable = () => table("Classificação da temporada 2025")
const rows = (of: HTMLElement) => within(of).getAllByRole("row").slice(1)
const names = (of: HTMLElement) => rows(of).map((row) => within(row).getAllByRole("cell")[1]!.textContent.match(/Ana|Caio|Duda|Enzo/)?.[0])
/** What each row has next to the position. */
const crowns = (of: HTMLElement) => rows(of).map((row) => row.querySelector("[role=img]")?.textContent)
const closeLink = () => screen.queryByRole("link", { name: CLOSE })

async function chooseSeason(name: string) {
  fireEvent.click(screen.getByRole("combobox", { name: "Temporada" }))
  const option = await screen.findByRole("option", { name })
  // Base UI ignores a click that did not start on the option.
  fireEvent.pointerDown(option)
  fireEvent.click(option)
}

test("shows the open season as the API ranks it, with the place of the reader", async () => {
  open()

  const shown = await openTable()
  expect(names(shown)).toEqual(["Ana", "Caio", "Duda"])
  expect(rows(shown).map((row) => within(row).getAllByRole("cell")[0]!.textContent)).toEqual(["11º lugar", "2", "2"])
  expect(rows(shown).map((row) => row.dataset.self)).toEqual([undefined, "true", undefined])
  expect(screen.getByText("2º")).toBeDefined()
  expect(screen.getByText("20 pts · 57% de aproveitamento")).toBeDefined()
  expect(screen.getByText("31 sessões")).toBeDefined()
  expect(crowns(shown)).toEqual(["1º lugar", undefined, undefined])
})

test("everybody tied in the 1st place leads, and nobody is called the champion", async () => {
  open({ handlers: { [ROUTES.ranking]: () => Response.json(rankingOf([ana, { ...duda, position: 1 }])) } })

  expect(crowns(await openTable())).toEqual(["1º lugar", "1º lugar"])
})

test("who is not in the list has no place of their own", async () => {
  open({ handlers: { [ROUTES.ranking]: () => Response.json(rankingOf([ana])) } })

  await openTable()
  expect(screen.queryByText("na temporada")).toBeNull()
})

test("leaves the guests to the API, which shows them only when asked to", async () => {
  open()
  const filter = await screen.findByRole("switch", { name: "Incluir convidados" })
  expect(filter.getAttribute("aria-checked")).toBe("false")
  expect(names(await openTable())).not.toContain("Enzo")

  fireEvent.click(filter)
  await waitFor(async () => expect(names(await openTable())).toEqual(["Enzo", "Ana", "Caio", "Duda"]))

  fireEvent.click(filter)
  await waitFor(async () => expect(names(await openTable())).toEqual(["Ana", "Caio", "Duda"]))
})

describe("the season", () => {
  test("is changed in the address, and marks the champions that the API says", async () => {
    open()
    await openTable()

    await chooseSeason("Temporada 2025")
    const shown = await closedTable()
    expect(window.location.search).toBe(`?season=${CLOSED_ID}`)
    expect(names(shown)).toEqual(["Duda", "Ana"])
    expect(crowns(shown)).toEqual(["Campeão da temporada", undefined])
    expect(screen.getByText("1 sessão")).toBeDefined()

    await chooseSeason("Temporada 2026")
    await openTable()
    expect(window.location.search).toBe("")
  })

  test("of the address is the one that opens", async () => {
    window.history.replaceState(null, "", `${PATH}?season=${CLOSED_ID}`)
    open()

    await closedTable()
  })

  test.each(["9c1d2e3f-4a5b-4c6d-8e7f-000000000000", "career", "../../outro"])("%j, which the group does not have, opens the current one", async (id) => {
    window.history.replaceState(null, "", `${PATH}?season=${encodeURIComponent(id)}`)
    const { reads } = open()

    await openTable()
    expect(reads().map(({ route }) => route)).toEqual([ROUTES.list, ROUTES.ranking])
  })

  test("is not a choice when there is only one", async () => {
    open({ handlers: { [ROUTES.list]: () => Response.json({ seasons: [openSeason] }) } })

    await openTable()
    expect(screen.queryByRole("combobox")).toBeNull()
  })
})

test("a season without games says so", async () => {
  open({
    handlers: {
      [ROUTES.list]: () => Response.json({ seasons: [{ ...openSeason, closedSessions: 0 }] }),
      [ROUTES.ranking]: () => Response.json(rankingOf([])),
    },
  })

  expect(await screen.findByRole("heading", { name: EMPTY })).toBeDefined()
  expect(screen.queryByRole("table")).toBeNull()
})

test("a season with games and nobody in the list does not say that it has none", async () => {
  open({ handlers: { [ROUTES.ranking]: () => Response.json(rankingOf([])) } })

  expect(await screen.findByRole("heading", { name: "Ninguém nesta classificação." })).toBeDefined()
  expect(screen.queryByText(EMPTY)).toBeNull()
})

describe("closing the season", () => {
  test.each(["owner", "admin"] as const)("is offered to the %s", async (role) => {
    open({ role })

    await openTable()
    expect(closeLink()?.getAttribute("href")).toBe(`/g/${SLUG}/seasons/close`)
  })

  test.each(["moderator", "player"] as const)("is not offered to the %s", async (role) => {
    open({ role })

    await openTable()
    expect(closeLink()).toBeNull()
  })

  test("is not offered for one that is already closed", async () => {
    window.history.replaceState(null, "", `${PATH}?season=${CLOSED_ID}`)
    open({ role: "owner" })

    await closedTable()
    expect(closeLink()).toBeNull()
  })
})

describe("without internet", () => {
  // The query tries once more by itself, a second later.
  const SLOW = { timeout: 4_000 }

  test("a first read says so, and can be tried again", async () => {
    const { handlers } = open({ handlers: { [ROUTES.list]: offline } })
    const retry = await screen.findByRole("button", { name: "Tentar de novo" }, SLOW)
    expect(screen.getByText("Sem conexão. Tenta de novo em instantes.")).toBeDefined()

    handlers[ROUTES.list] = () => Response.json({ seasons: [openSeason] })
    handlers["GET /groups"] = offline
    fireEvent.click(retry)
    expect(names(await openTable())).toEqual(["Ana", "Caio", "Duda"])
  })

  test("the ranking on the screen stays when reading it again fails, and says that it is old", async () => {
    const { handlers, queryClient } = open()
    await openTable()

    handlers[ROUTES.ranking] = offline
    act(() => void queryClient.invalidateQueries({ queryKey: seasonsKey(SLUG) }))
    await screen.findByText(STALE, {}, SLOW)
    expect(names(await openTable())).toEqual(["Ana", "Caio", "Duda"])

    const renewed: SeasonRanking = rankingOf([duda])
    handlers[ROUTES.ranking] = () => Response.json(renewed)
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }))
    await waitFor(() => expect(screen.queryByText(STALE)).toBeNull())
    expect(names(await openTable())).toEqual(["Duda"])
  })
})
