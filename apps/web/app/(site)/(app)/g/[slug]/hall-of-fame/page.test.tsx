import type { HallOfFame, HallOfFameSession } from "@meujogo/shared"
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../features/group-shell/testing"
import { startAt, useSearchParams } from "../../../../../../features/navigation/address-testing"
import { refusal, renderInGroup, SLUG } from "../../../../../../features/players/test-support"
import {
  CLOSED_ID,
  closedSeason,
  offline,
  openSeason,
  SEASON_ROUTES,
  stubSeasons,
} from "../../../../../../features/seasons/test-support"
import { ana, bia, black, caio, duda, red } from "../../../../../../features/sessions/next-match-test-support"
import { identityOf } from "../../../../../../features/sessions/test-support"
import Page from "./page"

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "racha-do-bolinha" }),
  useRouter: () => router,
  useSelectedLayoutSegments: () => ["hall-of-fame"],
  useSearchParams: () => useSearchParams(),
}))
vi.mock("../../../../../../lib/auth-client", () => ({ authClient: auth }))

const PATH = `/g/${SLUG}/hall-of-fame`
const ROUTE = `GET /groups/${SLUG}/hall-of-fame`
const PHOTO = "https://api.test/champion-photo?v=1"
const EMPTY = "Nenhum campeão ainda nesta temporada."

const teamOf = ({ id, name, colorName, colorHex }: typeof red) => ({ id, name, colorName, colorHex })
const wonBy = (last: number, fields: Partial<HallOfFameSession>): HallOfFameSession => ({
  id: `33333333-3333-4333-8333-00000000000${String(last)}`,
  startsAt: `2026-11-1${String(last)}T23:00:00.000Z`,
  champions: [{ team: teamOf(red), players: [caio, ana] }],
  championPhotoUrl: null,
  ...fields,
})
const current: HallOfFame = {
  season: openSeason,
  seasonChampions: null,
  sessions: [
    wonBy(7, {
      champions: [
        { team: teamOf(red), players: [caio, identityOf("Jogador removido")] },
        { team: teamOf(black), players: [duda] },
      ],
    }),
    wonBy(0, { championPhotoUrl: PHOTO }),
  ],
}
const last: HallOfFame = {
  season: closedSeason,
  seasonChampions: [{ player: bia, value: 1 }],
  sessions: [wonBy(3, {})],
}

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

function open(handlers: Parameters<typeof stubSeasons>[0] = {}) {
  const api = stubSeasons({
    [SEASON_ROUTES.list]: () => Response.json({ seasons: [openSeason, closedSeason] }),
    [ROUTE]: () => Response.json(api.state.query === `?season=${CLOSED_ID}` ? last : current),
    ...handlers,
  })
  return { ...api, queryClient: renderInGroup(<Page />, "player") }
}

const cards = () => screen.findAllByRole("article")

test("has a card for each session, in the order of the API, with the photo or the vests, and who played", async () => {
  open()
  const [shared, alone, ...others] = await cards()

  expect(others).toEqual([])
  expect(within(shared!).getByRole("heading", { name: "17/11 · Time Vermelho e Time Preto" })).toBeDefined()
  expect(within(shared!).getByText("Caio e Jogador removido")).toBeDefined()
  expect(within(shared!).queryByRole("img")).toBeNull()
  expect(within(alone!).getByRole("heading", { name: "10/11 · Time Vermelho" })).toBeDefined()
  expect(within(alone!).getByText("2 campeões")).toBeDefined()
  expect(within(alone!).getByRole("img", { name: "Foto do campeão: Time Vermelho, 10/11" }).getAttribute("src")).toBe(PHOTO)
  expect(screen.getByRole("heading", { level: 1, name: "Hall da Fama" })).toBeDefined()
  expect(screen.queryByRole("region", { name: /da temporada/ })).toBeNull()
})

describe("a season", () => {
  test("that is over has its champion at the top, and stays in the address", async () => {
    open()
    await cards()
    fireEvent.click(screen.getByRole("combobox", { name: "Temporada" }))
    fireEvent.click(await screen.findByRole("option", { name: "Temporada 2025" }))

    const champion = await screen.findByRole("region", { name: "Campeão da temporada" })
    expect(within(champion).getByText("Bia")).toBeDefined()
    expect(champion.querySelector("[data-slot=emblem]")?.textContent).toContain("1º")
    expect(window.location.search).toBe(`?season=${CLOSED_ID}`)
    expect((await cards()).map((card) => within(card).getByRole("heading").textContent)).toEqual(["13/11 · Time Vermelho"])
  })

  test("with a tie in everything has all its champions", async () => {
    startAt(`${PATH}?season=${CLOSED_ID}`)
    open({ [ROUTE]: () => Response.json({ ...last, seasonChampions: [ana, bia].map((player) => ({ player, value: 1 })) }) })

    const champions = await screen.findByRole("region", { name: "Campeões da temporada" })
    expect(within(champions).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["AAna", "BBia"])
  })

  test("without a session has nobody yet", async () => {
    open({ [ROUTE]: () => Response.json({ ...current, sessions: [] }) })

    expect(await screen.findByRole("heading", { name: EMPTY })).toBeDefined()
  })
})

test("tells that it is loading, that it failed, and tries again", async () => {
  const { handlers } = open({ [SEASON_ROUTES.list]: offline })
  expect(screen.getByRole("status", { name: "Carregando o Hall da Fama" })).toBeDefined()
  const retry = await screen.findByRole("button", { name: "Tentar de novo" }, { timeout: 5000 })

  handlers[SEASON_ROUTES.list] = () => Response.json({ seasons: [openSeason] })
  fireEvent.click(retry)
  expect(await cards()).toHaveLength(2)
  expect(screen.queryByRole("combobox")).toBeNull()
})

test("what was read stays on the screen when it cannot be read again", async () => {
  const { handlers, queryClient } = open()
  await cards()
  handlers[ROUTE] = () => refusal(500, "internal", "Erro.")
  void queryClient.invalidateQueries({ queryKey: ["groups", SLUG, "seasons"] })

  await waitFor(() => expect(screen.getByText("Não deu para atualizar.")).toBeDefined(), { timeout: 5000 })
  expect(await cards()).toHaveLength(2)
})
