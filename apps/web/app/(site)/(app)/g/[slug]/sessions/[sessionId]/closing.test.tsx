import { toast, toastUndo } from "@meujogo/ui/components/ui/sonner"
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { OTHER_SESSION } from "../../../../../../../features/access/test-support"
import type { SettledAccess } from "../../../../../../../features/access/resolve-redirect"
import { outboxesOf } from "../../../../../../../features/connection/outboxes"
import { groupsAs, SESSION } from "../../../../../../../features/group-shell/testing"
import { refusal, SLUG } from "../../../../../../../features/players/test-support"
import { playersKey } from "../../../../../../../features/players/player-queries"
import {
  ASK,
  askToClose,
  champion,
  closed,
  CLOSING_ROUTES as ROUTES,
  confirm,
  CONFIRM,
  inQuestion,
  isRevealed,
  question,
  openSession,
  ranking,
  reminder,
  seven,
  wait,
  type Opening,
} from "../../../../../../../features/sessions/closing-test-support"
import { black, button, hear, pass, red, session, tap } from "../../../../../../../features/sessions/next-match-test-support"
import { later, playedMatchOf } from "../../../../../../../features/sessions/test-support"
import { ACCESS_QUERY_KEY } from "../../../../../../../lib/query-client"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const NOTHING_SAVED = "Não deu para encerrar. Nada foi aplicado. Tenta de novo."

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

const open = (opening?: Opening) => openSession(<Page />, opening)
const ask = (opening?: Opening) => askToClose(<Page />, opening)

describe("without a connection", () => {
  const SCORE_ONLY = "Sem conexão. O placar volta quando a internet voltar."
  const OFFLINE = new TypeError("Failed to fetch")

  test("the operator, who has nothing to mark here, is told what who watches is", async () => {
    auth.getSession.mockRejectedValue(OFFLINE)
    await open()

    expect(screen.getByRole("status", { name: "Conexão" }).textContent).toBe(SCORE_ONLY)
  })

  test("the band holds the taps for an instant when its message takes more room", async () => {
    auth.getSession.mockRejectedValue(OFFLINE)
    const { queryClient } = await open()
    const outboxes = outboxesOf(queryClient)
    const match = { sessionId: session.id, matchId: "m1" }
    act(() => outboxes.set(match, { count: 1, state: "held" }))
    await wait()
    act(() => outboxes.remove(match))
    expect(screen.getByRole("status", { name: "Conexão" }).textContent).toBe(SCORE_ONLY)
    const prepare = () => fireEvent.click(button("Preparar a partida 2"), { detail: 1 })
    await pass(499)
    prepare()
    expect(navigation.push).not.toHaveBeenCalled()
    await pass(1)
    prepare()

    expect(navigation.push).toHaveBeenCalledOnce()
  })

  test("what a match still has to send holds the closing", async () => {
    const { queryClient } = await open()
    act(() => outboxesOf(queryClient).set({ sessionId: session.id, matchId: "m1" }, { count: 2, state: "held" }))
    expect(screen.getByRole("status", { name: "Conexão" }).textContent).toBe("Sem conexão · 2 lances para enviar")
    expect(button(ASK).getAttribute("aria-disabled")).toBe("true")
    act(() => outboxesOf(queryClient).remove({ sessionId: session.id, matchId: "m1" }))
    await tap(ASK)
    expect(question()).toBeNull()
    await wait()
    await tap(ASK)

    expect(question()).not.toBeNull()
  })
})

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
  ] as const)("not %s", async (_, role, fields) => {
    await open({ role, handlers: { [ROUTES.session]: () => Response.json({ ...session, ...fields }) } })

    expect(screen.getByRole("heading", { name: "Partidas" })).toBeDefined()
    expect(screen.queryByRole("button", { name: ASK })).toBeNull()
  })
})

describe("a question that went away by itself does not come back without a tap", () => {
  test("after the reader is no longer an admin, once the last match ends", async () => {
    const api = await ask()
    api.queryClient.setQueryData<SettledAccess>(ACCESS_QUERY_KEY, (access) =>
      access?.status === "signed_in" ? { ...access, groups: groupsAs("moderator") } : access
    )
    await wait()
    expect(question()).toBeNull()

    api.has.session = { ...session, plannedMatches: 1 }
    await hear()
    await wait()
    expect(button(ASK).getAttribute("aria-disabled")).toBe("false")
    expect(question()).toBeNull()
  })

  test("after somebody else started a match, once it ends", async () => {
    const api = await ask()
    const second = playedMatchOf({ id: black.id, number: 2, status: "in_progress" })
    api.has.session = { ...session, matches: [...session.matches, second] }
    await hear()
    await wait()
    expect(question()).toBeNull()

    api.has.session = { ...session, matches: [...session.matches, { ...second, status: "finished" }] }
    await hear()
    await wait()
    expect(button(ASK)).toBeDefined()
    expect(question()).toBeNull()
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
    expect(isRevealed()).toBe(true)
    expect(champion()?.getAttribute("aria-label")).toBe("Campeão: Time Preto")
    expect(screen.getByRole("status", { name: "Andamento da sessão" }).textContent).toBe(
      "A sessão foi encerrada. Campeão: Time Preto."
    )
    expect(api.queryClient.getQueryState([...playersKey(SLUG), "all"])?.isInvalidated).toBe(true)
    fireEvent.click(undoButton)
    expect(undo).not.toHaveBeenCalled()
  })

  test("by somebody else gives the focus of what went away to the title of the result", async () => {
    const api = await open()
    button(ASK).focus()
    api.has.session = closed
    await hear()

    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Sessão de terça" }))
    expect(isRevealed()).toBe(true)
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
