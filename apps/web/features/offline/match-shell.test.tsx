import { IDBFactory } from "fake-indexeddb"
import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { AttendanceResponse, GroupRole, Session } from "@meujogo/shared"
import { toast, Toaster } from "@meujogo/ui/components/ui/sonner"
import { createQueryClient } from "../../lib/query-client"
import { groupsAs, SESSION as ACCOUNT } from "../group-shell/testing"
import { createDeviceCommandQueue } from "../match/adapters/device-command-queue"
import { activeAccount, forgetEverySnapshot, readSnapshot, setActiveAccount, writeSnapshot } from "../match/adapters/device-snapshots"
import { button, goalOf, idOf, matchWith, PLACE, PLAYERS, ROUTES, scoreIs, SESSION } from "../match/ui/testing"
import { REFUSED_SENDER, refusal, stubApi } from "../players/test-support"
import { attendanceOf, attendancePlayerOf } from "../sessions/test-support"
import { MatchShell } from "./match-shell"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock("next/navigation", () => ({
  useParams: () => ({}),
  useRouter: () => null,
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("../../lib/auth-client", () => ({ authClient: auth }))

const NOW = Date.UTC(2031, 0)
const USER_ID = ACCOUNT.user.id
const reload = vi.fn()
/** What is ready gets its turn. */
const turn = () => new Promise((resolve) => setTimeout(resolve))
const lost = () => Promise.reject(new TypeError("Failed to fetch"))

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date", "performance"] })
  vi.stubGlobal("indexedDB", new IDBFactory())
  vi.stubEnv("OFFLINE_SHELL", "on")
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never
  window.history.replaceState(null, "", `/g/${PLACE.slug}/sessions/${PLACE.sessionId}/matches/${PLACE.matchId}`)
  auth.getSession.mockImplementation(lost)
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

async function keep({ role = "admin", match = matchWith([goalOf(1, PLAYERS.ANA)]), accountId = USER_ID, attendance = null, session = SESSION }: { role?: GroupRole; match?: ReturnType<typeof matchWith>; accountId?: string; attendance?: AttendanceResponse | null; session?: Session } = {}) {
  await setActiveAccount(accountId)
  await writeSnapshot({
    accountId,
    matchId: PLACE.matchId,
    group: groupsAs(role)[0]!,
    match: { ...match, receivedAtMs: performance.now(), receivedAtWallMs: Date.now() },
    session: { ...session, changeover: null },
    attendance,
  })
}

/** With the API out of reach, except for what a test puts back. */
function openShell(answers: Parameters<typeof stubApi>[0] = {}) {
  const api = stubApi(new Proxy(answers, { get: (has, route: string) => has[route] ?? (route === REFUSED_SENDER ? undefined : lost) }))
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MatchShell reload={reload} />
      <Toaster />
    </QueryClientProvider>
  )
  return api
}

const signedIn = (groups = groupsAs("admin")) => {
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
  return { "GET /groups": () => Response.json({ groups }) }
}

it("without the match on the device, says there is no connection, and trying again waits for the page", async () => {
  const postMessage = vi.fn(() => expect(reload).not.toHaveBeenCalled())
  vi.stubGlobal("navigator", Object.create(navigator, { serviceWorker: { value: { controller: { postMessage } } } }))
  openShell()
  expect((await screen.findByRole("alert")).textContent).toContain("Sem conexão. Tenta de novo em instantes.")
  fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }))

  expect(postMessage).toHaveBeenCalledExactlyOnceWith("wait-for-page")
  expect(reload).toHaveBeenCalledOnce()
  expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull()
})

describe("without network", () => {
  it("shows the match as it was kept, with what waits to be sent and the time that went by", async () => {
    await keep()
    const command = { type: "goal", clientEventId: idOf(101), playedS: 60, seenPauses: [], playerId: PLAYERS.ANA.id, isPenalty: false } as const
    await createDeviceCommandQueue({ accountId: USER_ID, ...PLACE }).append({ command, givenAtMs: 0, givenAtWallMs: NOW })
    vi.setSystemTime(NOW + 2 * 60_000)
    openShell()

    await screen.findByLabelText("Time Amarelo 2, Time Vermelho 0")
    expect(screen.getByRole("timer").textContent).toContain("5:00")
  })

  it("takes a goal, which outlives the page", async () => {
    await keep()
    openShell()
    fireEvent.click(await screen.findByRole("button", { name: /^Marcar gol de Ana/ }))
    await waitFor(() => scoreIs(2, 0))
    cleanup()
    openShell()

    await screen.findByLabelText("Time Amarelo 2, Time Vermelho 0")
  })

  it("a goal of a single match, past the first hour, outlives the page and goes once the network is back", async () => {
    const single = { ...SESSION, matchFormat: "single" as const, plannedMatches: 1 }
    const waiting = async () => (await createDeviceCommandQueue({ accountId: USER_ID, ...PLACE }).read()).pending
    const { startedAt } = matchWith([])
    const now = { durationMin: 90, serverNow: new Date(Date.parse(startedAt) + 70 * 60_000).toISOString() }
    await keep({ match: matchWith([], now), session: single })
    openShell()
    expect((await screen.findByRole("timer")).textContent).toContain("20:00")
    fireEvent.click(button(/^Marcar gol de Ana/))
    await waitFor(() => scoreIs(1, 0))
    await waitFor(async () => expect(await waiting()).toHaveLength(1))
    cleanup()

    let recorded = matchWith([], now)
    const api = openShell({
      ...signedIn(),
      [ROUTES.match]: () => Response.json(recorded),
      [ROUTES.session]: () => Response.json(single),
      [ROUTES.events]: () => {
        recorded = matchWith([goalOf(1, PLAYERS.ANA)], now)
        return Response.json(recorded)
      },
    })
    await waitFor(() => expect(api.writes()).toHaveLength(1))

    expect(api.writes()[0]?.body).toMatchObject({ playerId: PLAYERS.ANA.id, playedS: 70 * 60 })
    await waitFor(async () => expect(await waiting()).toEqual([]))
    await waitFor(() => scoreIs(1, 0))
  })

  it("holds who goes back, and says why", async () => {
    await keep()
    openShell()
    // The match brings its own button, in place of the one that is there while it opens.
    await screen.findByLabelText(/^Time Amarelo/)
    fireEvent.click(button("Voltar"))

    expect(await screen.findByText("Sem conexão. Tenta de novo em instantes.")).toBeDefined()
    expect(button("Voltar")).toBeDefined()
  })

  it("does not open what is of another account", async () => {
    await keep({ accountId: "u2" })
    await setActiveAccount(USER_ID)
    openShell()

    expect(await screen.findByRole("button", { name: "Tentar de novo" })).toBeDefined()
  })
})

describe("without network, after the clocks of the device came apart", () => {
  const showsLeft = (label: string) => waitFor(() => expect(screen.getByRole("timer").textContent).toContain(label))
  const jump = (ms: number) => vi.setSystemTime(Date.now() + ms)

  it("a page opened again counts from the last hour of the server what went by on the wall", async () => {
    await keep()
    openShell()
    await showsLeft("7:00")
    vi.advanceTimersByTime(30_000)
    await showsLeft("6:30")
    jump(60_000)
    vi.advanceTimersByTime(30_000)
    await showsLeft("6:00")

    cleanup()
    const wallMs = Date.now()
    vi.useRealTimers()
    vi.useFakeTimers({ now: wallMs, toFake: ["Date", "performance"] })
    openShell()
    await showsLeft("5:00")
  })

  it("a goal only goes once the server tells the time, and with the right second", async () => {
    await keep()
    const answers: Parameters<typeof stubApi>[0] = {}
    const api = openShell(answers)
    await showsLeft("7:00")
    jump(3 * 60 * 60_000)
    fireEvent.click(await screen.findByRole("button", { name: /^Marcar gol de Ana/ }))
    await screen.findByText(/1 lance para enviar/)
    expect(api.writes()).toEqual([])

    const { startedAt } = matchWith([])
    const serverNow = new Date(Date.parse(startedAt) + 240_000).toISOString()
    Object.assign(answers, signedIn(), {
      [ROUTES.match]: () => Response.json(matchWith([goalOf(1, PLAYERS.ANA)], { serverNow })),
      [ROUTES.session]: () => Response.json(SESSION),
      [ROUTES.events]: () => new Promise(() => {}),
    })
    vi.advanceTimersByTime(500)
    fireEvent.click(button("Sem assistência"))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    vi.advanceTimersByTime(500)
    fireEvent.click(button(/^Marcar gol de Caio/))
    await waitFor(() => expect(api.writes()).toHaveLength(1))

    // The question about the assist took a second since the goal.
    expect(api.writes()[0]?.body).toMatchObject({ playerId: PLAYERS.ANA.id, playedS: 239 })
  })
})

describe("after somebody else used the device", () => {
  const comeBack = (type: "pagehide" | "pageshow") => act(() => void window.dispatchEvent(Object.assign(new Event(type), { persisted: true })))
  const returnToTab = () => act(() => void document.dispatchEvent(new Event("visibilitychange")))
  const open = async () => {
    await keep()
    openShell()
    await screen.findByLabelText(/^Time Amarelo/)
  }

  it("the way back of the browser shows nothing of the match, which is opened again from the start", async () => {
    await open()
    comeBack("pagehide")
    expect(screen.queryByLabelText(/^Time Amarelo/)).toBeNull()
    comeBack("pageshow")
    await waitFor(() => expect(reload).toHaveBeenCalled())

    expect(screen.queryByLabelText(/^Time Amarelo/)).toBeNull()
  })

  it.each([
    ["is of another account", () => setActiveAccount("u2")],
    ["is of nobody", () => forgetEverySnapshot()],
  ])("without network, an old tab takes the match away when the device %s", async (_, change) => {
    await open()
    await change()
    returnToTab()
    await waitFor(() => expect(reload).toHaveBeenCalled())

    expect(screen.queryByLabelText(/^Time Amarelo/)).toBeNull()
  })

  it("an old tab of the same account stays as it is", async () => {
    await open()
    returnToTab()
    // Asked after the tab asked the same, so by then the tab knows.
    await act(async () => void (await activeAccount()))
    await act(turn)

    expect(reload).not.toHaveBeenCalled()
    expect(screen.getByLabelText(/^Time Amarelo/)).toBeDefined()
  })
})

it.each(["/g/%ff/sessions/x/matches/y", "/g/a%20b/sessions/x/matches/y"])("the address %s, which cannot be of a match, opens nothing", async (address) => {
  window.history.replaceState(null, "", address)
  openShell()

  expect(await screen.findByRole("button", { name: "Tentar de novo" })).toBeDefined()
})

describe("once the API answers, it wins over what was kept", () => {
  const kept = () => readSnapshot(PLACE, { ms: 0, wallMs: NOW })

  it("shows the match as it is now", async () => {
    await keep()
    openShell({
      ...signedIn(),
      [ROUTES.match]: () => Response.json(matchWith([goalOf(1, PLAYERS.ANA), goalOf(2, PLAYERS.CAIO)])),
      [ROUTES.session]: () => Response.json(SESSION),
    })

    expect(await screen.findByLabelText("Time Amarelo 1, Time Vermelho 1")).toBeDefined()
    expect(reload).not.toHaveBeenCalled()
  })

  it("takes the match away when the session of the person is over", async () => {
    await keep()
    auth.getSession.mockResolvedValue({ data: null, error: null })
    openShell()
    await waitFor(() => expect(reload).toHaveBeenCalled())

    expect(screen.queryByLabelText(/^Time Amarelo/)).toBeNull()
    expect(await activeAccount()).toBeNull()
  })

  it("takes the match away when another account is signed in", async () => {
    await keep()
    auth.getSession.mockResolvedValue({ data: { ...ACCOUNT, user: { ...ACCOUNT.user, id: "u2" } }, error: null })
    openShell({ "GET /groups": () => Response.json({ groups: groupsAs("admin") }) })
    await waitFor(() => expect(reload).toHaveBeenCalled())

    expect(screen.queryByLabelText(/^Time Amarelo/)).toBeNull()
  })

  it("takes the match away when the person is no longer in the group", async () => {
    await keep()
    openShell(signedIn([]))
    await waitFor(() => expect(reload).toHaveBeenCalled())

    expect(screen.queryByLabelText(/^Time Amarelo/)).toBeNull()
    expect(await kept()).toBeNull()
  })

  it.each([ROUTES.match, ROUTES.session])("takes the match away when %s is forbidden", async (route) => {
    await keep()
    openShell({ ...signedIn(), [route]: () => refusal(403, "forbidden", "Sem acesso.") })
    await waitFor(() => expect(reload).toHaveBeenCalled())

    expect(screen.queryByLabelText(/^Time Amarelo/)).toBeNull()
    expect(await kept()).toBeNull()
  })

  it("who can come in is not offered without network after the API refused to say it", async () => {
    await keep({ attendance: attendanceOf({ players: [attendancePlayerOf({ name: "Gil", status: "queued", queuePosition: 1 })] }) })
    openShell({
      ...signedIn(),
      [ROUTES.match]: () => Response.json(matchWith([])),
      [ROUTES.session]: () => Response.json(SESSION),
      [ROUTES.attendance]: () => refusal(404, "not_found", "Não encontramos."),
    })
    await waitFor(async () => expect((await kept())?.attendance).toBeNull())
    cleanup()
    auth.getSession.mockImplementation(lost)
    openShell()
    fireEvent.click(await screen.findByRole("button", { name: "Mais opções" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Substituir jogador" }))

    expect(await screen.findByText("Sem conexão. Tenta de novo em instantes.")).toBeDefined()
    expect(screen.queryByRole("heading", { name: "Quem sai?" })).toBeNull()
  })

  it("takes the match away when the group no longer has it", async () => {
    await keep()
    openShell({ ...signedIn(), [ROUTES.match]: () => refusal(404, "not_found", "Não encontramos.") })

    expect(await screen.findByText("Não encontramos esse jogo.")).toBeDefined()
    await act(() => waitFor(async () => expect(await kept()).toBeNull()))
  })
})
