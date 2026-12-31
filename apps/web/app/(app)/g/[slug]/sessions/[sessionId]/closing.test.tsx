import type { ClosingPreview, GroupRole } from "@meujogo/shared"
import { toast, toastUndo } from "@meujogo/ui/components/ui/sonner"
import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { OTHER_SESSION } from "../../../../../../features/access/test-support"
import { SESSION } from "../../../../../../features/group-shell/testing"
import { refusal, renderInGroup, SLUG, type stubApi } from "../../../../../../features/players/test-support"
import { playersKey } from "../../../../../../features/players/player-queries"
import {
  champion,
  closed,
  CLOSING_ROUTES as ROUTES,
  inQuestion,
  question,
  ranking,
  reminder,
  stubClosing,
  unrated,
  wait,
} from "../../../../../../features/sessions/closing-test-support"
import { black, button, hear, pass, red, session, tap } from "../../../../../../features/sessions/next-match-test-support"
import { later, nextMatchOf, playedMatchOf } from "../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId],
}))
vi.mock("../../../../../../lib/auth-client", () => ({ authClient: auth }))

const ASK = "Encerrar a sessão"
const CONFIRM = "Encerrar sessão"
const NOTHING_SAVED = "Não deu para encerrar. Nada foi aplicado. Tenta de novo."
const seven = { ...ranking, unratedPlayers: unrated("Ana", "Bia", "Caio", "Duda", "Enzo", "Gil", "Hugo") }

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal("scrollTo", vi.fn())
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  navigation.slug = SLUG
  navigation.sessionId = session.id
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

type Options = { role?: GroupRole; preview?: ClosingPreview; handlers?: Parameters<typeof stubApi>[0] }

async function open({ role = "admin", preview, handlers }: Options = {}) {
  const api = stubClosing(preview, { [ROUTES.next]: () => Response.json(nextMatchOf()), ...handlers })
  const queryClient = renderInGroup(<Page />, role)
  await wait()
  return { ...api, queryClient }
}

async function ask(options?: Options) {
  const api = await open(options)
  await tap(ASK)
  await wait()
  return api
}

async function confirm() {
  fireEvent.click(inQuestion(CONFIRM))
  await pass(50)
}

describe("the question", () => {
  test("shows what the API would save, and nothing that was worked out here", async () => {
    await ask()

    const table = within(question()!).getByRole("table", { name: "Classificação" })
    const names = within(table).getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("cell")[1]?.textContent)
    expect(names).toEqual(["Preto", "Amarelo", "Vermelho"])
    expect(question()?.textContent).toContain("A classificação fica assim e o ELO é aplicado agora.")
    expect(question()?.textContent).toContain("Campeão: Time Preto")
  })

  test("names the co-champions, and follows a correction made elsewhere", async () => {
    const api = await ask()
    api.handlers[ROUTES.preview] = () => Response.json({ ...ranking, champions: [red.id, black.id] })
    await hear()

    expect(question()?.textContent).toContain("Cocampeões: Vermelho e Preto")
  })

  test("cannot be confirmed before the preview comes, nor by the second tap of the one that asked", async () => {
    const preview = later()
    const api = await open({ handlers: { [ROUTES.preview]: () => preview.response } })
    await tap(ASK)
    expect(inQuestion(CONFIRM).disabled).toBe(true)
    expect(screen.getByRole("status", { name: "Carregando a classificação" })).toBeDefined()

    preview.answer(Response.json(ranking))
    await pass(50)
    await confirm()
    expect(api.writes()).toEqual([])
  })

  test("without a preview only offers to read it again", async () => {
    const api = await ask({ handlers: { [ROUTES.preview]: () => refusal(400, "bad", "Não deu para ler.") } })
    expect(question()?.textContent).toContain("Não deu para ler.")
    expect(within(question()!).queryByRole("button", { name: CONFIRM })).toBeNull()

    api.handlers[ROUTES.preview] = () => Response.json(ranking)
    fireEvent.click(inQuestion("Tentar de novo"))
    await wait()
    expect(inQuestion(CONFIRM).disabled).toBe(false)
  })
})

describe("who can ask", () => {
  test("the moderator is told why not, before the last match", async () => {
    await open({ role: "moderator" })

    const asking = button(ASK)
    expect(asking.getAttribute("aria-disabled")).toBe("true")
    const reasonId = asking.getAttribute("aria-describedby")!
    expect(document.getElementById(reasonId)?.textContent).toBe("Só o admin encerra antes da última partida.")
    await tap(ASK)
    expect(question()).toBeNull()
  })

  test("the moderator can, once every match was played", async () => {
    const limit = { ...session, plannedMatches: 1 }
    await ask({ role: "moderator", handlers: { [ROUTES.session]: () => Response.json(limit) } })

    expect(question()).not.toBeNull()
  })

  test.each([
    ["a player", "player", {}],
    ["anybody, with a match in progress", "owner", { matches: [playedMatchOf({ status: "in_progress" })] }],
    ["anybody, with a tiebreak to choose", "owner", { matches: [playedMatchOf({ status: "awaiting_tiebreak" })] }],
  ] as const)("not %s", async (_, role, fields) => {
    await open({ role, handlers: { [ROUTES.session]: () => Response.json({ ...session, ...fields }) } })

    expect(screen.getByRole("heading", { name: "Partidas" })).toBeDefined()
    expect(screen.queryByRole("button", { name: ASK })).toBeNull()
  })
})

describe("closing", () => {
  test("waits for the answer, and then shows the result to who closed it", async () => {
    const answer = later()
    const api = await ask({ handlers: { [ROUTES.close]: () => answer.response } })
    api.queryClient.setQueryData([...playersKey(SLUG), "all"], { players: [] })
    const undo = vi.fn()
    toastUndo("Gol de Ana", undo)
    await confirm()
    expect(inQuestion(CONFIRM).getAttribute("aria-busy")).toBe("true")
    fireEvent.keyDown(question()!, { key: "Escape" })
    fireEvent.click(inQuestion("Continuar"))
    await pass(50)
    expect(question()).not.toBeNull()
    const undoButton = button("Desfazer")

    answer.answer(Response.json(closed))
    await wait()
    expect(question()).toBeNull()
    expect(document.activeElement).toBe(champion())
    expect(champion()?.getAttribute("aria-label")).toBe("Campeão: Time Preto")
    expect(screen.getByRole("status", { name: "Andamento da sessão" }).textContent).toBe(
      "A sessão foi encerrada. Campeão: Time Preto."
    )
    expect(api.queryClient.getQueryState([...playersKey(SLUG), "all"])?.isInvalidated).toBe(true)
    fireEvent.click(undoButton)
    expect(undo).not.toHaveBeenCalled()
  })

  test("two taps send one request, and the second one does nothing in the reminder", async () => {
    const api = await ask({ preview: seven })
    fireEvent.click(inQuestion(CONFIRM))
    fireEvent.click(inQuestion(CONFIRM))
    await pass(50)
    expect(api.writes()).toHaveLength(1)

    fireEvent.click(within(reminder()!).getByRole("button", { name: "Avaliar agora" }))
    fireEvent.click(within(reminder()!).getByRole("button", { name: "Depois" }))
    await pass(50)
    expect(navigation.push).not.toHaveBeenCalled()
    expect(reminder()).not.toBeNull()
  })

  test("a failure that saved nothing says so, and can be tried again", async () => {
    const api = await ask()
    const close = api.handlers[ROUTES.close]!
    api.handlers[ROUTES.close] = () => refusal(503, "session_busy", "Alguém está mexendo.")
    await confirm()
    await wait()
    expect(question()?.textContent).toContain(NOTHING_SAVED)

    api.handlers[ROUTES.close] = close
    await confirm()
    await wait()
    expect(champion()).not.toBeNull()
  })

  test("a refusal is told in the words of the API, even when it closes the question", async () => {
    const api = await ask()
    api.handlers[ROUTES.close] = () => {
      api.has.session = { ...session, matches: [...session.matches, playedMatchOf({ id: black.id, number: 2, status: "in_progress" })] }
      return refusal(409, "match_in_progress", "Tem partida em andamento.")
    }
    await confirm()
    await wait()

    expect(question()).toBeNull()
    expect(screen.getByText("Tem partida em andamento.")).toBeDefined()
    expect(document.activeElement).not.toBe(document.body)
  })

  test("without an answer, the session tells whether it was closed", async () => {
    const api = await ask({ preview: seven })
    api.handlers[ROUTES.close] = () => {
      api.has.session = closed
      throw new TypeError("Failed to fetch")
    }
    await confirm()
    await wait()

    expect(champion()).not.toBeNull()
    expect(reminder()).not.toBeNull()
  })

  test("without an answer, and with the session still open, nothing is claimed", async () => {
    await ask({
      handlers: {
        [ROUTES.close]: () => {
          throw new TypeError("Failed to fetch")
        },
      },
    })
    await confirm()
    await wait()

    expect(question()?.textContent).toContain("Não deu para confirmar se a sessão foi encerrada. Tenta de novo.")
    expect(question()?.textContent).not.toContain("Nada foi aplicado")
  })

  test("is not sent for another account that signed in on this browser", async () => {
    const api = await ask()
    auth.getSession.mockResolvedValue(OTHER_SESSION)
    api.handlers["GET /groups"] = () => Response.json({ groups: [] })
    await confirm()
    await wait()

    expect(api.writes()).toEqual([])
    expect(screen.getByText("Outra conta entrou neste navegador. A sessão não foi encerrada.")).toBeDefined()
  })
})

describe("the reminder of who is not rated", () => {
  async function close(options?: Options) {
    const api = await ask({ preview: seven, ...options })
    await confirm()
    await wait()
    return api
  }

  test("names three, counts the others, and leads to the ratings of who played", async () => {
    await close()

    expect(reminder()?.textContent).toContain("7 jogadores sem avaliação")
    expect(reminder()?.textContent).toContain("Avaliar ajuda o próximo sorteio a sair equilibrado.")
    expect(within(reminder()!).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["AAna", "BBia", "CCaio"])
    expect(within(reminder()!).getByText("+4")).toBeDefined()

    await tap("Avaliar agora")
    expect(navigation.push).toHaveBeenCalledWith(
      `/g/${SLUG}/manage/players/ratings?filter=last-session&session=${session.id}`
    )
    expect(reminder()).toBeNull()
  })

  test("left for later, leaves the result with the focus, and does not come back", async () => {
    const api = await close({ preview: { ...ranking, unratedPlayers: unrated("Ana") } })
    expect(reminder()?.textContent).toContain("1 jogador sem avaliação")

    await tap("Depois")
    const isFollowed = fireEvent.click(screen.getByRole("link", { name: "Como chegar" }), { detail: 2 })
    expect(isFollowed).toBe(false)
    await wait()
    expect(document.activeElement).toBe(champion())
    await hear()
    await wait()
    expect(api.has.session.status).toBe("closed")
    expect(reminder()).toBeNull()
  })

  test("opens once for who closed it, even when the news gets here before the answer", async () => {
    const answer = later()
    const api = await ask({ preview: seven, handlers: { [ROUTES.close]: () => answer.response } })
    await confirm()
    api.has.session = closed
    await api.queryClient.refetchQueries({ queryKey: ["groups", SLUG, "sessions", "detail"] })
    await wait()
    expect(champion()).not.toBeNull()
    expect(reminder()).toBeNull()

    answer.answer(Response.json(closed))
    await wait()
    expect(reminder()).not.toBeNull()
  })

  test.each<[string, Options]>([
    ["the moderator", { role: "moderator" }],
    ["who closed it with everybody rated", { preview: { ...ranking, unratedPlayers: [] } }],
  ])("is not for %s", async (_, { role, preview = seven }) => {
    const api = await open({ role, preview })
    api.has.session = { ...session, plannedMatches: 1 }
    await hear()
    await tap(ASK)
    await wait()
    await confirm()
    await wait()

    expect(champion()).not.toBeNull()
    expect(reminder()).toBeNull()
  })

  test("that cannot be read leaves the result alone", async () => {
    const api = await ask({ preview: seven })
    api.handlers[ROUTES.preview] = () => refusal(404, "not_found", "Não achei.")
    await confirm()
    await wait()

    expect(champion()).not.toBeNull()
    expect(reminder()).toBeNull()
  })

  test("is not for who only hears that it was closed elsewhere", async () => {
    const api = await open({ preview: seven })
    api.has.session = closed
    await hear()
    await wait()

    expect(champion()).not.toBeNull()
    expect(reminder()).toBeNull()
    expect(screen.getByRole("status", { name: "Andamento da sessão" }).textContent).toContain("Campeão: Time Preto")
  })
})
