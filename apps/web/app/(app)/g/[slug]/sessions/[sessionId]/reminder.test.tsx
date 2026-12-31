import type { ClosingPreview, GroupRole } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { SettledAccess } from "../../../../../../features/access/resolve-redirect"
import { groupsAs, SESSION } from "../../../../../../features/group-shell/testing"
import { refusal, renderInGroup, SLUG, type stubApi } from "../../../../../../features/players/test-support"
import { unratedPlayersQuery } from "../../../../../../features/sessions/closing-queries"
import {
  champion,
  closed,
  CLOSING_ROUTES as ROUTES,
  inQuestion,
  ranking,
  reminder,
  stubClosing,
  unrated,
  wait,
} from "../../../../../../features/sessions/closing-test-support"
import { hear, pass, session, tap } from "../../../../../../features/sessions/next-match-test-support"
import { later, nextMatchOf } from "../../../../../../features/sessions/test-support"
import { ACCESS_QUERY_KEY } from "../../../../../../lib/query-client"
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

  test("takes the names with it when the reader is no longer an admin", async () => {
    const api = await close()
    expect(reminder()).not.toBeNull()
    api.queryClient.setQueryData<SettledAccess>(ACCESS_QUERY_KEY, (access) =>
      access?.status === "signed_in" ? { ...access, groups: groupsAs("moderator") } : access
    )
    await wait()

    expect(reminder()).toBeNull()
    expect(api.queryClient.getQueryData(unratedPlayersQuery(SLUG, session.id).queryKey)).toBeUndefined()
  })

  test("refused for the role, reads the access again", async () => {
    const api = await ask({ preview: seven })
    const readAccess = vi.fn(() => Response.json({ groups: groupsAs("moderator") }))
    api.handlers["GET /groups"] = readAccess
    api.handlers[ROUTES.preview] = () => refusal(403, "forbidden", "Você não pode fazer isso.")
    await confirm()
    await wait()

    expect(readAccess).toHaveBeenCalled()
    expect(champion()).not.toBeNull()
    expect(reminder()).toBeNull()
  })

  test.each([
    ["failed after a temporary error", () => refusal(503, "unavailable", "Tenta de novo.")],
    ["could not reach the API", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("comes later when the first read %s, and says nothing meanwhile", async (_, fail) => {
    const api = await ask({ preview: seven })
    const read = api.handlers[ROUTES.preview]!
    api.handlers[ROUTES.preview] = fail
    await confirm()
    await pass(5_000)
    expect(champion()).not.toBeNull()
    expect(reminder()).toBeNull()
    expect(screen.queryByRole("alert")).toBeNull()

    api.handlers[ROUTES.preview] = read
    await pass(15_000)
    expect(reminder()).not.toBeNull()
  })
})

describe("when nobody knows whether the try closed the session", () => {
  const lost = () => Promise.reject(new TypeError("Failed to fetch"))

  /** The answer is lost, and so is the read that would tell. */
  async function closeInTheDark() {
    const api = await ask({ preview: seven })
    const read = api.handlers[ROUTES.session]!
    api.handlers[ROUTES.close] = lost
    api.handlers[ROUTES.session] = lost
    await confirm()
    await pass(5_000)
    api.handlers[ROUTES.session] = read
    return api
  }

  test("the reminder opens once the session is seen closed, and only then", async () => {
    const api = await closeInTheDark()
    expect(reminder()).toBeNull()
    api.has.session = closed
    await hear()
    await wait()
    expect(champion()).not.toBeNull()
    expect(reminder()).not.toBeNull()

    await tap("Depois")
    await hear()
    await wait()
    expect(reminder()).toBeNull()
  })

  test("a failure of the API after saving is looked into before anything is said", async () => {
    const api = await ask({ preview: seven })
    api.handlers[ROUTES.close] = () => {
      api.has.session = closed
      return refusal(500, "internal_error", "Algo deu errado.")
    }
    await confirm()
    await wait()

    expect(champion()).not.toBeNull()
    expect(reminder()).not.toBeNull()
  })

  test("a later refusal tells that it did not, and then it is not for a closing elsewhere", async () => {
    const api = await closeInTheDark()
    await hear()
    await wait()
    api.handlers[ROUTES.close] = () => refusal(409, "match_in_progress", "Tem partida em andamento.")
    await confirm()
    await wait()
    api.has.session = closed
    await hear()
    await wait()

    expect(champion()).not.toBeNull()
    expect(reminder()).toBeNull()
  })
})
