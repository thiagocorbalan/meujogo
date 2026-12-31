import type { ClosingPreview, Session, SessionTeam } from "@meujogo/shared"
import { toast, toastUndo } from "@meujogo/ui/components/ui/sonner"
import { useQuery } from "@tanstack/react-query"
import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { SESSION as ACCOUNT } from "../group-shell/testing"
import { refusal, SLUG } from "../players/test-support"
import { CloseSession } from "./close-session"
import {
  ASK,
  askToClose,
  closed,
  CLOSING_ROUTES as ROUTES,
  confirm,
  CONFIRM,
  inQuestion,
  question,
  ranking,
  wait,
} from "./closing-test-support"
import { black, button, pass, session, tap } from "./next-match-test-support"
import { sessionQuery } from "./session-queries"
import { later } from "./test-support"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
const navigation = { slug: SLUG, sessionId: session.id, push: vi.fn(), replace: vi.fn(), back: vi.fn() }
vi.mock("next/navigation", () => ({
  useParams: () => navigation,
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId],
}))
vi.mock("../../lib/auth-client", () => ({ authClient: auth }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal("scrollTo", vi.fn())
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const CHANGED = "A classificação mudou. Confira e confirme de novo."
const [first, second, third] = ranking.standings as [Standing, Standing, Standing]
type Standing = ClosingPreview["standings"][number]
/** One team more than the question shows. */
const blue: SessionTeam = {
  ...black,
  id: "44444444-4444-4444-8444-000000000004",
  name: "Time Azul",
  colorName: "Azul",
  colorHex: "#2F6FD6",
  position: 4,
}
const fourTeams: Session = { ...session, teams: [...session.teams, blue] }
const fourth: Standing = { ...third, teamId: blue.id, position: 4 }
const seen: ClosingPreview = { ...ranking, standings: [first, second, third, fourth] }
/** The second took the place of the first. */
const corrected: ClosingPreview = {
  standings: [{ ...second, position: 1, points: 4 }, { ...first, position: 2 }, third, fourth],
  champions: [second.teamId],
}

function Closing({ block }: { block?: string }) {
  const { data } = useQuery(sessionQuery(SLUG, session.id))
  return data ? <CloseSession slug={SLUG} session={data} role="admin" accountId={ACCOUNT.user.id} closingBlock={block} /> : null
}

/** The question over the first ranking, in an API that only closes with the one that it has now. */
async function ask(start: { session: Session; preview: ClosingPreview } = { session: fourTeams, preview: seen }) {
  const now = { ...start }
  const api = await askToClose(<Closing />, {
    handlers: {
      [ROUTES.session]: () => Response.json(now.session),
      [ROUTES.preview]: () => Response.json(now.preview),
      [ROUTES.close]: ({ body }) => {
        if (JSON.stringify(body) !== JSON.stringify({ standings: now.preview.standings })) {
          return refusal(409, "standings_changed", CHANGED)
        }
        now.session = { ...closed, teams: now.session.teams }
        return Response.json(now.session)
      },
    },
  })
  return { ...api, now }
}

const leader = () => within(question()!).getAllByRole("row")[1]?.textContent
const alerts = () => screen.queryAllByRole("alert").map(({ textContent }) => textContent)
const bodies = (api: Awaited<ReturnType<typeof ask>>) => api.writes().map(({ body }) => body)

test("confirms every team of the ranking that is on the screen", async () => {
  const api = await ask()
  expect(within(question()!).getAllByRole("row")).toHaveLength(1 + 3)
  await confirm()

  expect(bodies(api)).toEqual([{ standings: seen.standings }])
  expect(question()).toBeNull()
})

describe("a team that was formed since the session was read", () => {
  const names = () =>
    within(question()!)
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell")[1]?.textContent)
  const withBlue: ClosingPreview = {
    standings: [{ ...fourth, position: 1, points: 6 }, first, second, third],
    champions: [blue.id],
  }

  /** The question is refused for a team that the session on the screen does not have. */
  async function refuse(readSession: () => Response | Promise<Response>) {
    const api = await ask({ session, preview: ranking })
    api.now.preview = withBlue
    api.handlers[ROUTES.session] = readSession
    await confirm()
    await pass(5_000)
    return api
  }

  test("waits for the session to be read before it can be confirmed", async () => {
    const read = later()
    const api = await refuse(() => read.response.then(() => Response.json(fourTeams)))
    expect(names()).toEqual(["Preto", "Amarelo", "Vermelho"])
    await confirm()
    expect(api.writes()).toHaveLength(1)

    read.answer(new Response())
    await wait()
    expect(names()).toEqual(["Azul", "Preto", "Amarelo"])
    await confirm()
    expect(bodies(api)[1]).toEqual({ standings: withBlue.standings })
  })

  test("can be tried again when the session cannot be read", async () => {
    const api = await refuse(() => refusal(400, "bad", "Não deu para ler."))
    expect(alerts()).toEqual(["Não deu para ler."])
    expect(within(question()!).queryByRole("button", { name: CONFIRM })).toBeNull()

    api.handlers[ROUTES.session] = () => Response.json(fourTeams)
    fireEvent.click(inQuestion("Tentar de novo"))
    await wait()
    expect(names()).toEqual(["Azul", "Preto", "Amarelo"])
    expect(inQuestion(CONFIRM).disabled).toBe(false)
  })
})

describe("a ranking that changed before the confirmation", () => {
  test("is shown in the same question, which says why and is confirmed again", async () => {
    const api = await ask()
    api.now.preview = corrected
    await confirm()
    await wait()

    expect(api.now.session.status).toBe("in_progress")
    expect(leader()).toContain("Amarelo")
    expect(alerts()).toEqual([CHANGED])
    expect(screen.getAllByText(CHANGED)).toHaveLength(1)

    const answer = later()
    const close = api.handlers[ROUTES.close]!
    api.handlers[ROUTES.close] = (call) => answer.response.then(() => close(call))
    await confirm()
    expect(alerts()).toEqual([])
    answer.answer(new Response())
    await wait()
    expect(bodies(api)).toEqual([{ standings: seen.standings }, { standings: corrected.standings }])
    expect(question()).toBeNull()
  })

  test("cannot be confirmed as it was while the new one is on its way, nor by a second tap when it comes", async () => {
    const api = await ask()
    const read = later()
    api.now.preview = corrected
    api.handlers[ROUTES.preview] = () => read.response
    await confirm()
    await wait()
    expect(leader()).toContain("Preto")
    expect(inQuestion(CONFIRM).getAttribute("aria-busy")).toBe("true")
    await confirm()
    expect(api.writes()).toHaveLength(1)

    read.answer(Response.json(corrected))
    await pass(50)
    expect(leader()).toContain("Amarelo")
    await confirm()
    expect(api.writes()).toHaveLength(1)
    await wait()
    await confirm()
    expect(api.writes()).toHaveLength(2)
  })

  test("that cannot be read again is asked for again, before anything is confirmed", async () => {
    const api = await ask()
    const read = api.handlers[ROUTES.preview]!
    api.now.preview = corrected
    api.handlers[ROUTES.preview] = () => refusal(400, "bad", "Não deu para ler.")
    await confirm()
    await wait()
    expect(alerts()).toEqual(["Não deu para ler."])
    expect(within(question()!).queryByRole("button", { name: CONFIRM })).toBeNull()

    api.handlers[ROUTES.preview] = read
    fireEvent.click(inQuestion("Tentar de novo"))
    await wait()
    expect(leader()).toContain("Amarelo")
    expect(alerts()).toEqual([CHANGED])
    expect(api.writes()).toHaveLength(1)
  })

  test("is not told again to who asks later", async () => {
    const api = await ask()
    api.now.preview = corrected
    await confirm()
    await wait()
    fireEvent.click(inQuestion("Continuar"))
    await wait()
    await tap(ASK)
    await wait()

    expect(question()).not.toBeNull()
    expect(alerts()).toEqual([])
  })

  test("by news from elsewhere does not take the tap that was meant for the one before", async () => {
    const api = await ask()
    api.now.preview = corrected
    void api.queryClient.invalidateQueries()
    await pass(50)
    expect(leader()).toContain("Amarelo")
    await confirm()
    expect(api.writes()).toEqual([])

    await wait()
    await confirm()
    expect(bodies(api)).toEqual([{ standings: corrected.standings }])
  })

  test("after a try without an answer, is refused and then confirmed", async () => {
    const api = await ask()
    const close = api.handlers[ROUTES.close]!
    api.handlers[ROUTES.close] = () => Promise.reject(new TypeError("Failed to fetch"))
    await confirm()
    await wait()
    expect(alerts()).toEqual(["Não deu para confirmar se a sessão foi encerrada. Tenta de novo."])

    api.handlers[ROUTES.close] = close
    api.now.preview = corrected
    await confirm()
    await wait()
    expect(alerts()).toEqual([CHANGED])

    await confirm()
    await wait()
    expect(api.now.session.status).toBe("closed")
    expect(question()).toBeNull()
  })
})

test("a session that was already closed answers with what was saved, and nothing can be undone", async () => {
  const api = await ask()
  const undo = vi.fn()
  toastUndo("Gol de Ana", undo)
  await pass(50)
  const undoButton = button("Desfazer")
  api.now.preview = corrected
  api.handlers[ROUTES.close] = () => Response.json(closed)
  await confirm()
  await wait()

  expect(api.queryClient.getQueryData(sessionQuery(SLUG, session.id).queryKey)).toMatchObject({ result: closed.result })
  expect(question()).toBeNull()
  fireEvent.click(undoButton)
  expect(undo).not.toHaveBeenCalled()
})
