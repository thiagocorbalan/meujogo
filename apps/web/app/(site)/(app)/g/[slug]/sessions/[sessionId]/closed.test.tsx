import type { GroupRole, Session } from "@meujogo/shared"
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../../features/group-shell/testing"
import { startAt, useSearchParams } from "../../../../../../../features/navigation/address-testing"
import { refusal, renderInGroup, SLUG } from "../../../../../../../features/players/test-support"
import { champion, closed, CLOSING_ROUTES, result, stubClosing } from "../../../../../../../features/sessions/closing-test-support"
import { rankingOf, scorerOf } from "../../../../../../../features/sessions/day-ranking-testing"
import { ana, black, red } from "../../../../../../../features/sessions/next-match-test-support"
import { sessionsKey } from "../../../../../../../features/sessions/session-queries"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSearchParams: () => useSearchParams(),
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

beforeEach(() => {
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  startAt("/")
  navigation.slug = SLUG
  navigation.sessionId = closed.id
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const fail = () => refusal(400, "bad", "Não deu.")
const ranking = rankingOf({ scorers: [scorerOf(ana, { goals: 2 })] })

function render(fields: Partial<Session> = {}, role: GroupRole = "player", handlers: Parameters<typeof stubClosing>[1] = {}) {
  const api = stubClosing(undefined, {
    [CLOSING_ROUTES.session]: () => Response.json({ ...closed, ...fields }),
    [CLOSING_ROUTES.ranking]: () => Response.json(ranking),
    ...handlers,
  })
  return { api, queryClient: renderInGroup(<Page />, role) }
}

async function open(...opening: Parameters<typeof render>) {
  const opened = render(...opening)
  await screen.findByRole("heading", { name: "Artilharia" })
  return opened
}

const sections = () => screen.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)
const listed = (title: string) =>
  within(screen.getByRole("heading", { name: title }).closest("section")!)
    .getAllByRole("listitem")
    .map(({ textContent }) => textContent)
const shareButton = () => screen.queryByRole("button", { name: "Compartilhar" })
const openMatches = () => fireEvent.click(screen.getByRole("tab", { name: "Partidas" }))

test("any member who opens a closed session sees how it ended, as it was saved, with nothing to manage", async () => {
  const { api } = await open()

  expect(screen.getAllByRole("heading", { level: 1 }).map(({ textContent }) => textContent)).toEqual(["Sessão de terça"])
  expect(screen.getByText("10/11 · Arena Vila Madalena")).toBeDefined()
  expect(champion()?.textContent).toBe("Campeão" + "Time Preto" + "3pontos")
  const [, first] = within(screen.getByRole("table", { name: "Classificação" })).getAllByRole("row")
  expect(first?.textContent).toContain("Preto")
  expect(sections()).toEqual(["Classificação", "Artilharia", "Campeões", "Variação de ELO", "Configuração do jogo"])
  expect(listed("Variação de ELO").map((text) => text?.match(/De \d{4} para \d{4}/)?.[0])).toEqual([
    "De 1200 para 1214",
    "De 1210 para 1202",
  ])
  openMatches()
  expect(listed("Partida")).toHaveLength(1)
  expect(screen.queryByRole("link", { name: /^Partida 1: / })).toBeNull()
  expect(screen.queryAllByRole("button", { name: /Encerrar|Cancelar|Preparar|Corrigir|Anular/ })).toEqual([])
  expect(api.reads().map(({ route }) => route)).toEqual([CLOSING_ROUTES.session, CLOSING_ROUTES.ranking])
})

test.each(["player", "admin"] as const)("the %s finds the settings of the game at the end, closed until asked for", async (role) => {
  await open({}, role)
  const title = screen.getByText("Configuração do jogo")
  const details = title.closest("details")!
  expect(details.open).toBe(false)
  fireEvent.click(title)

  expect(details.open).toBe(true)
  expect(within(details).getByText("Duração da partida").nextElementSibling?.textContent).toBe("10 min")
  expect(screen.getByRole("link", { name: "Como chegar" }).compareDocumentPosition(details)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
})

test("the admin opens a match of it from the list, and comes back to the same tab", async () => {
  await open({}, "admin")
  openMatches()

  const [match] = closed.matches
  expect(screen.getByRole("link", { name: /^Partida 1: / }).getAttribute("href")).toBe(
    `/g/${SLUG}/sessions/${closed.id}/matches/${match!.id}`
  )
  expect(window.location.search).toBe("?tab=matches")
})

test("leads back to the tab Jogo when it was opened by its address", async () => {
  await open()
  fireEvent.click(screen.getByRole("button", { name: "Voltar" }))

  expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/game`)
})

test("co-champions share the hero, and nobody's ELO is not a list", async () => {
  await open({ result: { ...result, champions: [red.id, black.id], elo: [] } })

  expect(champion()?.getAttribute("aria-label")).toBe("Cocampeões: Vermelho e Preto")
  expect(sections()).not.toContain("Variação de ELO")
})

test("a failure in the numbers of the players does not hide the rest", async () => {
  render({}, "player", { [CLOSING_ROUTES.ranking]: fail })

  expect((await screen.findByRole("alert")).textContent).toBe("Não deu para carregar os números da noite.")
  expect(champion()).not.toBeNull()
  expect(shareButton()).toBeNull()
  expect(sections()).toEqual(["Classificação", "Variação de ELO", "Configuração do jogo"])
})

describe("without internet", () => {
  test("what is on the screen stays", async () => {
    const { api, queryClient } = await open()
    Object.assign(api.handlers, { [CLOSING_ROUTES.session]: fail, [CLOSING_ROUTES.ranking]: fail })
    const before = api.reads().length
    await act(() => queryClient.invalidateQueries({ queryKey: sessionsKey(SLUG) }))
    await waitFor(() => expect(api.reads()).toHaveLength(before + 2))

    expect(champion()).not.toBeNull()
    expect(listed("Artilharia")).toHaveLength(1)
    expect(screen.queryByRole("alert")).toBeNull()
    const share = vi.fn<(data: ShareData) => Promise<void>>(() => Promise.resolve())
    vi.stubGlobal("navigator", Object.assign(Object.create(window.navigator) as object, { share }))
    fireEvent.click(shareButton()!)
    expect(share.mock.calls[0]?.[0].text).toContain("Artilheiro: Ana · 2 gols")
  })

  test("opening it says so, and can be tried again", async () => {
    const { api } = render({}, "player", { [CLOSING_ROUTES.session]: fail })
    await screen.findByRole("alert")
    expect(champion()).toBeNull()

    api.handlers[CLOSING_ROUTES.session] = () => Response.json(closed)
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }))
    await screen.findByRole("heading", { name: "Artilharia" })
  })
})

test("one without a result still opens, in the frame of the tab", async () => {
  const { api } = render({ result: null })
  await screen.findByText("Terça, 10/11")

  expect(champion()).toBeNull()
  expect(screen.getByRole("heading", { level: 1, name: "Jogo" })).toBeDefined()
  expect(screen.getByRole("heading", { name: "Configuração do jogo" }).closest("details")).toBeNull()
  expect(api.reads()).toHaveLength(1)
})

describe("the photo of the champion", () => {
  const PHOTO = "https://api.test/champion-photo?v=1"
  const withPhoto = { [CLOSING_ROUTES.ranking]: () => Response.json({ ...ranking, championPhotoUrl: PHOTO }) }

  test("is for every member, over who won", async () => {
    await open({}, "player", withPhoto)

    const champions = screen.getByRole("heading", { name: "Campeões" }).closest("section")!
    const photo = within(champions).getByRole("img", { name: "Foto do campeão: Time Preto, 10/11" })
    expect(photo.getAttribute("src")).toBe(PHOTO)
    expect(screen.queryByRole("button", { name: "Mais opções" })).toBeNull()
  })

  test.each(["admin", "owner"] as const)("the %s can send one, next to sharing the result", async (role) => {
    await open({}, role)

    expect(shareButton()).not.toBeNull()
    expect(screen.getByRole("button", { name: "Mais opções" })).toBeDefined()
    fireEvent.click(screen.getByRole("button", { name: "Enviar foto do campeão" }))
    expect(await screen.findByRole("dialog", { name: "Foto do campeão" })).toBeDefined()
  })
})
