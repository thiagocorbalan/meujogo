import type { GroupRole, Session } from "@meujogo/shared"
import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../../features/group-shell/testing"
import { renderInGroup, SLUG } from "../../../../../../../features/players/test-support"
import { champion, closed, CLOSING_ROUTES, result, stubClosing } from "../../../../../../../features/sessions/closing-test-support"
import { black, red } from "../../../../../../../features/sessions/next-match-test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

beforeEach(() => {
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  navigation.slug = SLUG
  navigation.sessionId = closed.id
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function open(fields: Partial<Session> = {}, role: GroupRole = "player") {
  const api = stubClosing(undefined, { [CLOSING_ROUTES.session]: () => Response.json({ ...closed, ...fields }) })
  renderInGroup(<Page />, role)
  await screen.findByText("Terça, 10/11")
  return api
}

const listed = (title: string) =>
  within(screen.getByRole("heading", { name: title }).closest("section")!)
    .getAllByRole("listitem")
    .map(({ textContent }) => textContent)

test("any member who opens a closed session sees how it ended, as it was saved", async () => {
  const api = await open()

  expect(champion()?.textContent).toBe("Campeão" + "Time Preto" + "3pontos")
  const [, first] = within(screen.getByRole("table", { name: "Classificação" })).getAllByRole("row")
  expect(first?.textContent).toContain("Preto")
  expect(listed("Partidas")).toHaveLength(1)
  expect(listed("Variação de ELO").map((text) => text?.match(/De \d{4} para \d{4}/)?.[0])).toEqual([
    "De 1200 para 1214",
    "De 1210 para 1202",
  ])
  expect(screen.queryAllByRole("button", { name: /Encerrar|Cancelar|Preparar/ })).toEqual([])
  expect(api.reads()).toHaveLength(1)
})

test.each(["player", "admin"] as const)("the %s finds the settings of the game at the end, closed until asked for", async (role) => {
  await open({}, role)
  const title = screen.getByText("Configuração do jogo")
  const details = title.closest("details")!
  expect(details.open).toBe(false)
  fireEvent.click(title)

  expect(details.open).toBe(true)
  expect(within(details).getByText("Duração da partida").nextElementSibling?.textContent).toBe("10 min")
  expect(screen.getByText("Variação de ELO").compareDocumentPosition(details)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
})

test("the admin opens a match of it from the list", async () => {
  await open({}, "admin")

  const [match] = closed.matches
  expect(screen.getByRole("link", { name: /^Partida 1: / }).getAttribute("href")).toBe(
    `/g/${SLUG}/sessions/${closed.id}/matches/${match!.id}`
  )
})

test("co-champions share the hero, and nobody's ELO is not a list", async () => {
  await open({ result: { ...result, champions: [red.id, black.id], elo: [] } })

  expect(champion()?.getAttribute("aria-label")).toBe("Cocampeões: Vermelho e Preto")
  expect(screen.queryByRole("heading", { name: "Variação de ELO" })).toBeNull()
})

test("one without a result still opens", async () => {
  await open({ result: null })

  expect(champion()).toBeNull()
  expect(screen.getByRole("heading", { name: "Configuração do jogo" }).closest("details")).toBeNull()
})
