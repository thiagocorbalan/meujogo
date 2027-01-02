import { useSyncExternalStore } from "react"
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react"
import { IDBFactory } from "fake-indexeddb"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { GroupRole } from "@meujogo/shared"
import { toast, toastFailure, toastNotice, toastUndo } from "@meujogo/ui/components/ui/sonner"
import type { QueryClient } from "@tanstack/react-query"
import type { SettledAccess } from "../../../../../../features/access/resolve-redirect"
import { PELADA, SESSION } from "../../../../../../features/group-shell/testing"
import { FakeEventSource } from "../../../../../../features/live/test-support"
import { keptCommands } from "../../../../../../features/match/ui/kept-commands"
import { matchQuery } from "../../../../../../features/match/ui/match-queries"
import { renderInGroup, SLUG, stubApi } from "../../../../../../features/players/test-support"
import { currentSessionQuery } from "../../../../../../features/sessions/session-queries"
import { currentOf, matchOf, sessionOf } from "../../../../../../features/sessions/test-support"
import { received } from "../../../../../../lib/device-clock"
import { ACCESS_QUERY_KEY } from "../../../../../../lib/query-client"
import SimulationLayout from "./layout"
import Page from "./page"

const navigation = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  return {
    slug: "",
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    listeners,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
})
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: useSyncExternalStore(navigation.subscribe, () => navigation.slug) }),
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegments: () => ["simulation"],
}))
vi.mock("../../../../../../lib/auth-client", () => ({ authClient: auth }))

const GAME_PATH = `/g/${SLUG}/game`
const REFUSED = "Só quem é admin simula partidas."

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2031, 0) })
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  vi.stubGlobal("scrollTo", vi.fn())
  navigation.slug = SLUG
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  window.localStorage.clear()
})

/** The API that has no answer for anything but the group: a write, or a read of a match, fails and is recorded. */
async function open(role: GroupRole = "admin") {
  const api = stubApi({})
  const queryClient = renderInGroup(
    <SimulationLayout>
      <Page />
    </SimulationLayout>,
    role
  )
  await settle()
  return { ...api, queryClient }
}

const pass = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000))
/** What just showed up starts to take the taps, and what is on its way out is gone. */
const settle = () => pass(0.6)
const button = (name: string | RegExp) => screen.getByRole("button", { name })
const tap = async (name: string | RegExp) => {
  fireEvent.click(button(name))
  await settle()
}
const banner = () => screen.queryByText("SIMULAÇÃO · nada é gravado")
const scoreIs = (home: number, away: number) =>
  expect(screen.getByLabelText(`Time Amarelo ${String(home)}, Time Vermelho ${String(away)}`)).toBeDefined()

type SignedIn = Extract<SettledAccess, { status: "signed_in" }>

async function changeAccess(queryClient: QueryClient, change: (access: SignedIn) => SignedIn) {
  act(() => {
    queryClient.setQueryData<SettledAccess>(ACCESS_QUERY_KEY, (access) =>
      access?.status === "signed_in" ? change(access) : access
    )
  })
  await settle()
}

const makeAll = (queryClient: QueryClient, role: GroupRole) =>
  changeAccess(queryClient, ({ groups, ...access }) => ({ ...access, groups: groups.map((group) => ({ ...group, role })) }))

async function choose(role: "dialog" | "alertdialog", name: string, option: string | RegExp) {
  const asked = within(screen.getByRole(role, { name }))
  expect(banner()).not.toBeNull()
  fireEvent.click(asked.getByRole("button", { name: option }))
  await settle()
}

async function finish() {
  await tap("Encerrar partida")
  await choose("alertdialog", "Encerrar a partida 1?", "Encerrar partida")
}

describe("who can simulate", () => {
  test.each(["owner", "admin"] as const)("the %s", async (role) => {
    await open(role)

    expect(screen.getByRole("heading", { level: 1, name: "Partida 1" })).toBeDefined()
    expect(banner()).not.toBeNull()
  })

  test.each(["moderator", "player"] as const)("not the %s, who is led to the tab Jogo", async (role) => {
    await open(role)

    expect(screen.getByRole("heading", { level: 2, name: REFUSED })).toBeDefined()
    expect(screen.getByRole("link", { name: "Ir para a aba Jogo" }).getAttribute("href")).toBe(GAME_PATH)
    expect(screen.queryByRole("timer")).toBeNull()
  })

  test("not who is no longer an admin, with the match open", async () => {
    const { queryClient } = await open()
    await makeAll(queryClient, "moderator")

    expect(screen.getByRole("heading", { level: 2, name: REFUSED })).toBeDefined()
    expect(screen.queryByRole("timer")).toBeNull()
  })
})

/** The match that the group is really playing, with what the screen of it keeps. */
function playForReal(queryClient: QueryClient) {
  const session = sessionOf({ status: "in_progress" })
  const place = { slug: SLUG, sessionId: session.id, matchId: matchOf().id }
  queryClient.setQueryData(currentSessionQuery(SLUG).queryKey, currentOf({ session }))
  queryClient.setQueryData(matchQuery(place).queryKey, received(matchOf()))
  keptCommands(queryClient, place, SESSION.user.id)
}

const cacheOf = (queryClient: QueryClient) =>
  new Map(queryClient.getQueryCache().getAll().map(({ queryHash, state }) => [queryHash, state.data]))

test("a whole match works, and nothing of it leaves the screen", async () => {
  vi.stubGlobal("indexedDB", new IDBFactory())
  const { queryClient, reads, writes } = await open()
  playForReal(queryClient)
  await settle()
  const openDatabase = vi.spyOn(indexedDB, "open")
  const cached = cacheOf(queryClient)
  const stored = JSON.stringify(window.localStorage)

  await pass(60)
  await tap("Marcar gol de Fulano")
  await choose("dialog", "Assistência de?", /Beltrano$/)
  scoreIs(1, 0)

  await tap("Gol contra")
  await choose("dialog", "Quem fez contra?", /^Sicrano/)
  scoreIs(1, 1)

  await tap("Pênalti")
  await choose("dialog", "Quem bate?", /^Tião Treino/)
  await choose("dialog", "Deu o quê?", "Gol")
  scoreIs(1, 2)

  await tap("Desfazer último")
  await choose("alertdialog", "Desfazer o gol de pênalti de Tião Treino?", "Desfazer")
  scoreIs(1, 1)

  await tap("Pausar o cronômetro")
  expect(button("Retomar o cronômetro")).toBeDefined()
  expect(screen.queryByRole("status", { name: "Conexão" })).toBeNull()
  await pass(100)
  await finish()

  expect(screen.getByText("Encerrada")).toBeDefined()
  expect(screen.getByText("Gol de Fulano · assist. Beltrano")).toBeDefined()
  expect(screen.getByText("Gol contra de Sicrano")).toBeDefined()
  expect(banner()).not.toBeNull()
  scoreIs(1, 1)

  expect([...reads(), ...writes()]).toEqual([])
  expect(FakeEventSource.opened).toEqual([])
  expect(cacheOf(queryClient)).toEqual(cached)
  expect(queryClient.getMutationCache().getAll()).toEqual([])
  expect(JSON.stringify(window.localStorage)).toBe(stored)
  expect(openDatabase).not.toHaveBeenCalled()
  expect(navigation.replace).not.toHaveBeenCalled()
})

test("nothing that came from the real match can still be undone, and what was not recorded there is still told", async () => {
  toastUndo("Gol de Ana registrado", vi.fn())
  toastFailure("Gol de Caio não foi registrado.")
  await open()

  expect(screen.queryByText("Gol de Ana registrado")).toBeNull()
  expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull()
  expect(screen.getByText("Gol de Caio não foi registrado.")).toBeDefined()
})

test("has only what a match without a session has", async () => {
  await open()
  await tap("Marcar gol de Fulano")
  await tap("Sem assistência")
  scoreIs(1, 0)
  expect(screen.getAllByRole("tab").map(({ textContent }) => textContent)).toEqual(["Marcar", "Linha do tempo"])
  expect(screen.queryByRole("button", { name: "Mais opções" })).toBeNull()
  await finish()

  expect(screen.getByRole("button", { name: "Completar assistência: Gol de Fulano" })).toBeDefined()
  expect(screen.queryByRole("button", { name: /^Corrigir lance/ })).toBeNull()
  expect(screen.queryByRole("button", { name: "Adicionar gol esquecido" })).toBeNull()
  expect(screen.queryByRole("link", { name: "Abrir o jogo" })).toBeNull()
})

test("simulating again starts from zero, with the focus on the title", async () => {
  await open()
  await pass(60)
  await tap("Marcar gol de Fulano")
  await tap("Sem assistência")
  scoreIs(1, 0)
  await finish()
  await tap("Simular de novo")

  scoreIs(0, 0)
  expect(screen.getByRole("timer").textContent).toBe("10:00")
  expect(button("Desfazer último").getAttribute("aria-disabled")).toBe("true")
  expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
  expect(screen.queryByText("Gol de Fulano registrado")).toBeNull()
})

test("the button after the end leads out", async () => {
  await open()
  await finish()
  await tap("Sair")

  expect(navigation.replace).toHaveBeenCalledWith(GAME_PATH)
})

describe("leaving in the middle", () => {
  const goToOtherGroup = () => {
    act(() => {
      navigation.slug = PELADA
      navigation.listeners.forEach((listener) => listener())
    })
  }
  const signInAsMarta = (queryClient: QueryClient) =>
    changeAccess(queryClient, (access) => ({ ...access, account: { ...access.account, id: "u2", email: "marta@email.com" } }))

  test.each([
    [
      "another group",
      async () => {
        goToOtherGroup()
        await settle()
      },
    ],
    ["another account", signInAsMarta],
  ])("for %s throws the match away, with its notices, and keeps the ones of others", async (_, leave) => {
    const { queryClient } = await open()
    await makeAll(queryClient, "admin")
    act(() => void toastNotice("Gol de Ana registrado"))
    await tap("Marcar gol de Fulano")
    expect(screen.getByText("Gol de Fulano registrado")).toBeDefined()
    await leave(queryClient)
    await settle()

    expect(screen.queryByText("Gol de Fulano registrado")).toBeNull()
    scoreIs(0, 0)
    expect(screen.getByText("Gol de Ana registrado")).toBeDefined()
  })

  test("a tap on the way back of a notice that is going away says nothing", async () => {
    await open()
    await tap("Marcar gol de Fulano")
    const undo = button("Desfazer")
    goToOtherGroup()
    fireEvent.click(undo)
    await settle()

    expect(screen.queryByText(/desfeito/)).toBeNull()
  })
})

test("waking up with the clock of the browser stopped shows the time that passed", async () => {
  await open()
  const show = (state: "visible" | "hidden") => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(state)
    act(() => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })))
  }
  show("hidden")
  // Only the clock on the wall goes on.
  vi.setSystemTime(Date.now() + 240_000)
  show("visible")

  await settle()
  expect(screen.getByRole("timer").textContent).toBe("05:59")
})
