import type { GroupRole, NextMatch, Session } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react"
import { useState } from "react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../../../features/group-shell/testing"
import { FakeEventSource } from "../../../../../../../../features/live/test-support"
import { refusal, renderInGroup, SLUG } from "../../../../../../../../features/players/test-support"
import {
  CLOSING_ROUTES as ROUTES,
  champion,
  inQuestion,
  question,
  ranking,
  reminder,
  stubClosing,
  unrated,
  wait,
} from "../../../../../../../../features/sessions/closing-test-support"
import { black, button, hear, pass, red, session, tap } from "../../../../../../../../features/sessions/next-match-test-support"
import { later, nextMatchOf, playedMatchOf } from "../../../../../../../../features/sessions/test-support"
import SessionPage from "../page"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "next"],
}))
vi.mock("../../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const over = nextMatchOf({ step: "limit_reached", suggestion: null, waitingTeams: [] })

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

async function open(role: GroupRole, next: NextMatch, fields: Partial<Session> = {}) {
  const api = stubClosing({ ...ranking, unratedPlayers: unrated("Ana") }, { [ROUTES.next]: () => Response.json(next) })
  api.has.session = { ...session, ...fields }
  renderInGroup(<Router />, role)
  await wait()
  return api
}

/** Goes to the session once the page leads to it. */
function Router() {
  const [path, setPath] = useState<string | null>(null)
  navigation.replace.mockImplementation(setPath)
  return path === `/g/${SLUG}/sessions/${session.id}` ? <SessionPage /> : <Page />
}

test("after the last match, closing is the action of the hero, also for the moderator", async () => {
  await open("moderator", over, { plannedMatches: 1 })
  const hero = document.querySelector<HTMLElement>('[data-slot="hero"]')!
  expect(hero.contains(button("Encerrar a sessão"))).toBe(true)

  await tap("Encerrar a sessão")
  expect(question()).not.toBeNull()
})

test("after the last match, the band that shows up holds the tap on closing for an instant", async () => {
  await open("admin", over, { plannedMatches: 1 })
  // A question that closed in another test also holds the taps, and the clock starts over with each one.
  await pass(5_000)
  act(() => FakeEventSource.last.send("ready"))
  act(() => FakeEventSource.last.fail())
  expect(screen.getByRole("status", { name: "Conexão" }).textContent).toBe("Reconectando…")
  const ask = async () => {
    fireEvent.click(button("Encerrar a sessão"), { detail: 1 })
    await wait()
  }
  await ask()
  expect(question()).toBeNull()
  await ask()

  expect(question()).not.toBeNull()
})

test("between two matches it is an action in text, that leads to the result and to the reminder there", async () => {
  await open("admin", nextMatchOf())
  expect(document.querySelector('[data-slot="hero"]')?.textContent).not.toContain("Encerrar")
  await tap("Encerrar a sessão")
  await wait()
  fireEvent.click(inQuestion("Encerrar sessão"))
  await pass(50)

  expect(champion()).not.toBeNull()
  expect(reminder()).not.toBeNull()
  await wait()
  await tap("Depois")
  expect(document.activeElement).toBe(champion())
})

describe("without a connection", () => {
  const BLOCKED = "Precisa de internet para encerrar."

  test.each([
    ["in the hero", over],
    ["in text", nextMatchOf()],
  ])("closing %s says that it waits, and does not ask", async (_, next) => {
    auth.getSession.mockRejectedValue(new TypeError("Failed to fetch"))
    await open("admin", next)
    expect(screen.getByRole("status", { name: "Conexão" }).textContent).toBe("Sem conexão. O placar volta quando a internet voltar.")
    expect(button("Encerrar a sessão").getAttribute("aria-disabled")).toBe("true")
    expect(document.getElementById(button("Encerrar a sessão").getAttribute("aria-describedby") ?? "")?.textContent).toBe(BLOCKED)
    await tap("Encerrar a sessão")

    expect(question()).toBeNull()
  })

  test("the open question cannot be confirmed", async () => {
    await open("admin", nextMatchOf())
    await tap("Encerrar a sessão")
    await wait()
    auth.getSession.mockRejectedValue(new TypeError("Failed to fetch"))
    act(() => FakeEventSource.last.fail())
    await pass(3_000)

    expect(question()?.textContent).toContain(BLOCKED)
    expect(inQuestion("Encerrar sessão").getAttribute("aria-disabled")).toBe("true")
  })
})

describe("the question, with a match that somebody else played meanwhile", () => {
  const CHANGED = "A classificação mudou. Confira e confirme de novo."
  const second = playedMatchOf({ id: "77777777-7777-4777-8777-000000000002", number: 2, teamAId: red.id, teamBId: black.id })
  const matches = [...session.matches, second]
  const [first, ...others] = ranking.standings
  const corrected = { ...ranking, standings: [{ ...first!, points: 6 }, ...others], unratedPlayers: unrated("Ana") }
  const nextOf = (step: "ready" | "limit_reached") => Response.json({ ...(step === "ready" ? nextMatchOf() : over), lastMatchId: second.id })

  /** Without any news of the match, until the API refuses the ranking from before it. */
  async function confirmLate(step: "ready" | "limit_reached" = "ready") {
    const api = await open("admin", nextMatchOf())
    await tap("Encerrar a sessão")
    await wait()
    const close = api.handlers[ROUTES.close]!
    api.has.session = { ...session, matches, plannedMatches: step === "ready" ? session.plannedMatches : 2 }
    api.handlers[ROUTES.preview] = () => Response.json(corrected)
    api.handlers[ROUTES.next] = () => nextOf(step)
    api.handlers[ROUTES.close] = (call) =>
      JSON.stringify(call.body) === JSON.stringify({ standings: corrected.standings })
        ? close(call)
        : refusal(409, "standings_changed", CHANGED)
    return api
  }

  function expectAskedAgain() {
    expect(within(question()!).getByRole("alert").textContent).toBe(CHANGED)
    expect(within(question()!).getAllByRole("row")[1]?.textContent).toContain("6")
  }

  test.each(["session", "next"] as const)("is asked again while only the %s was not read", async (late) => {
    const api = await confirmLate()
    const read = later()
    const readNow = api.handlers[ROUTES[late]]!
    api.handlers[ROUTES[late]] = () => read.response
    fireEvent.click(inQuestion("Encerrar sessão"))
    await wait()
    expect(screen.getByRole("status", { name: /Carregando/, hidden: true })).toBeDefined()
    expectAskedAgain()

    api.handlers[ROUTES[late]] = readNow
    read.answer(await readNow({ route: "", body: undefined }))
    await wait()
    expectAskedAgain()
  })

  test.each(["ready", "limit_reached"] as const)("is asked again with the next one %s, and closes the session", async (step) => {
    await confirmLate(step)
    fireEvent.click(inQuestion("Encerrar sessão"))
    await wait()
    expect(document.querySelector('[data-slot="hero"]')?.textContent).toContain(step === "ready" ? "Começar a partida 3" : "partidas jogadas")
    expectAskedAgain()

    fireEvent.click(inQuestion("Encerrar sessão"))
    await wait()
    expect(champion()).not.toBeNull()
    expect(reminder()).not.toBeNull()
  })

  test.each(["ready", "limit_reached"] as const)("left with the next one %s, gives the focus to the button that asks now", async (step) => {
    await confirmLate(step)
    fireEvent.click(inQuestion("Encerrar sessão"))
    await wait()
    fireEvent.click(inQuestion("Continuar"))
    await wait()

    expect(question()).toBeNull()
    expect(document.activeElement).toBe(button("Encerrar a sessão"))
  })

  test("goes away while the match is played, and does not come back once it ends", async () => {
    const api = await open("admin", nextMatchOf())
    await tap("Encerrar a sessão")
    api.has.session = { ...session, matches: [...session.matches, { ...second, status: "in_progress" }] }
    await hear()
    await wait()
    expect(question()).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))

    api.has.session = { ...session, matches }
    api.handlers[ROUTES.next] = () => nextOf("ready")
    await hear()
    await wait()
    expect(button("Encerrar a sessão")).toBeDefined()
    expect(question()).toBeNull()
  })
})
