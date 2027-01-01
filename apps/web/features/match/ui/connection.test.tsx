import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { FakeEventSource } from "../../live/test-support"
import { startAt, useSearchParams } from "../../navigation/address-testing"
import { button, ENDED, goalOf, matchWith, openMatch, PLACE, PLAYERS, ROUTES, scoreIs, startMatch } from "./testing"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
const navigation = { ...PLACE, push: vi.fn(), replace: vi.fn(), back: vi.fn() }
vi.mock("next/navigation", () => ({
  useParams: () => navigation,
  useRouter: () => navigation,
  useSearchParams: () => useSearchParams(),
  useSelectedLayoutSegments: () => ["sessions", PLACE.sessionId, "matches", PLACE.matchId],
}))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

const lost = () => Promise.reject(new TypeError("Failed to fetch"))
const HELD = "Sem conexão · 1 lance para enviar"
const BLOCKED = "Precisa de internet para encerrar."

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2031, 0), toFake: ["Date", "performance"] })
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
  vi.stubGlobal("scrollTo", vi.fn())
  startAt("/")
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const band = () => screen.getByRole("status", { name: "Conexão", hidden: true }).textContent
const tapGoal = () => fireEvent.click(button("Marcar gol de Ana"))
const finish = () => button("Encerrar partida")
const settle = () => vi.advanceTimersByTime(500)
/** As a finger does it. */
const touch = (target: HTMLElement) => fireEvent.click(target, { detail: 1 })

/** With the channel ready. */
async function open(...opening: Parameters<typeof openMatch>) {
  const api = await openMatch(...opening)
  await waitFor(() => expect(FakeEventSource.open).toHaveLength(1))
  act(() => FakeEventSource.last.send("ready"))
  return api
}

/** With a goal that could not be sent. */
async function markOffline() {
  const api = await open(matchWith([]))
  expect(band()).toBe("")
  api.handlers[ROUTES.events] = lost
  tapGoal()
  await waitFor(() => expect(band()).toBe(HELD))
  return api
}

function comeBack(api: Awaited<ReturnType<typeof open>>) {
  api.handlers[ROUTES.events] = () => {
    api.has.match = matchWith([goalOf(101, PLAYERS.ANA)])
    return Response.json(api.has.match)
  }
  act(() => FakeEventSource.last.fail())
  act(() => void window.dispatchEvent(new Event("online")))
  return waitFor(() => expect(FakeEventSource.open).toHaveLength(1))
}

describe("what could not be sent", () => {
  test("is on the band, without a notice over the score, until it goes", async () => {
    const api = await markOffline()
    scoreIs(1, 0)
    expect(screen.queryByRole("alert")).toBeNull()
    await comeBack(api)
    act(() => FakeEventSource.last.send("ready"))

    expect(await screen.findByText("Lances enviados.")).toBeDefined()
    await waitFor(() => expect(band()).toBe(""))
  })

  test("is marked in the timeline, and nothing else is", async () => {
    const api = await open(matchWith([goalOf(7, PLAYERS.CAIO)]))
    api.handlers[ROUTES.events] = lost
    tapGoal()
    await waitFor(() => expect(band()).toBe(HELD))
    settle()
    act(() => screen.getByRole("tab", { name: "Linha do tempo" }).click())
    const rowOf = async (text: string) => within((await screen.findByText(text)).closest("li")!)

    expect((await rowOf("Gol de Ana")).queryByTitle("Ainda não enviado")).not.toBeNull()
    expect((await rowOf("Gol de Caio")).queryByTitle("Ainda não enviado")).toBeNull()
  })

  test("holds the taps for an instant when the band moves what is under the finger", async () => {
    await markOffline()
    touch(button("Marcar gol de Caio"))
    scoreIs(1, 0)
    settle()
    touch(button("Marcar gol de Caio"))

    scoreIs(1, 1)
  })
})

describe("ending the match", () => {
  test("waits for the connection, says why, and does not take a tap as it comes back", async () => {
    const api = await markOffline()
    expect(finish().getAttribute("aria-disabled")).toBe("true")
    expect(document.getElementById(finish().getAttribute("aria-describedby") ?? "")?.textContent).toBe(BLOCKED)
    await comeBack(api)
    act(() => FakeEventSource.last.send("ready"))
    await waitFor(() => expect(finish().getAttribute("aria-disabled")).not.toBe("true"))
    fireEvent.click(finish())
    expect(screen.queryByRole("alertdialog")).toBeNull()
    settle()
    fireEvent.click(finish())

    expect(await screen.findByRole("alertdialog")).toBeDefined()
  })

  test("cannot be confirmed when the connection is lost with the question open", async () => {
    await open(matchWith([]))
    fireEvent.click(finish())
    const question = within(await screen.findByRole("alertdialog"))
    auth.getSession.mockImplementation(lost)
    act(() => FakeEventSource.last.fail())
    act(() => void window.dispatchEvent(new Event("online")))

    await question.findByText(BLOCKED)
    expect(question.getByRole("button", { name: "Encerrar partida" }).getAttribute("aria-disabled")).toBe("true")
    expect(question.getByRole("button", { name: "Continuar jogando" }).getAttribute("aria-disabled")).not.toBe("true")
  })
})

test("who stays after a draw waits for the connection too", async () => {
  auth.getSession.mockImplementation(lost)
  startMatch(matchWith([], { number: 1, status: "awaiting_tiebreak", endedAt: ENDED.endedAt, canReopen: true }))
  const question = within(await screen.findByRole("dialog", { name: "Deu empate. Quem fica?" }))
  await question.findByText(BLOCKED)

  for (const name of ["Confirmar", "Cancelar"]) {
    expect(question.getByRole("button", { name }).getAttribute("aria-disabled")).toBe("true")
  }
})

test.each([
  ["who only watches", "player", {}],
  ["who operates a match that is over", "admin", ENDED],
] as const)("%s is told of the connection alone", async (_, role, fields) => {
  auth.getSession.mockImplementation(lost)
  startMatch(matchWith([], fields), { role })

  await waitFor(() => expect(band()).toBe("Sem conexão. O placar volta quando a internet voltar."))
  expect(screen.queryByText(BLOCKED)).toBeNull()
})
