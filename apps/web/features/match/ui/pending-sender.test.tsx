import { IDBFactory } from "fake-indexeddb"
import { act, cleanup, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import type { MatchCommand } from "@meujogo/engines"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { refusal, renderInGroup, stubApi } from "../../players/test-support"
import { shortDay } from "../../sessions/game-clock"
import { createDeviceCommandQueue } from "../adapters/device-command-queue"
import { PendingSender } from "./pending-sender"
import { goalOf, matchWith, PLACE, PLAYERS, ROUTES, SESSION } from "./testing"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "racha-do-bolinha" }),
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegments: () => [],
}))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

const GOAL_ID = "99999999-9999-4999-8999-000000000101"
const goal: MatchCommand = { type: "goal", clientEventId: GOAL_ID, playedS: 60, seenPauses: [], playerId: PLAYERS.ANA.id, isPenalty: false }
const queueOf = (accountId: string) => createDeviceCommandQueue({ accountId, ...PLACE })
/** What an account marked before the app was closed. */
const leave = (accountId = ACCOUNT.user.id) => queueOf(accountId).append({ command: goal, givenAtMs: 0, givenAtWallMs: Date.now() })

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2031, 0), toFake: ["Date", "performance"] })
  vi.stubGlobal("indexedDB", new IDBFactory())
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const accepted = () => Response.json(matchWith([goalOf(101, PLAYERS.ANA)]))

function openApp(answer: () => Response | Promise<Response>) {
  const api = stubApi({
    [ROUTES.match]: () => Response.json(matchWith([])),
    [ROUTES.session]: () => Response.json(SESSION),
    [ROUTES.events]: answer,
  })
  renderInGroup(<PendingSender />, "admin")
  return api
}
const pendingOf = async (accountId: string) => (await queueOf(accountId).read()).pending.length

test("on any screen, sends what was left on the device", async () => {
  await leave()
  const api = openApp(accepted)
  await waitFor(() => expect(api.writes()).toHaveLength(1))

  expect(api.writes()).toMatchObject([{ sender: ACCOUNT.user.id, body: { clientEventId: GOAL_ID, playedS: 60 } }])
  await waitFor(async () => expect(await pendingOf(ACCOUNT.user.id)).toBe(0))
  expect(await screen.findByText("Lances enviados.")).toBeDefined()
})

test.each([
  ["the connection is back", () => window.dispatchEvent(new Event("online"))],
  ["the person is back on the tab", () => document.dispatchEvent(new Event("visibilitychange"))],
])("without a connection says that it waits, and sends when %s", async (_, comeBack) => {
  await leave()
  let isOnline = false
  const api = openApp(() => (isOnline ? accepted() : Promise.reject(new TypeError("Failed to fetch"))))
  await screen.findByText("Sem conexão · 1 lance para enviar")
  isOnline = true
  act(() => void comeBack())

  expect(await screen.findByText("Lances enviados.")).toBeDefined()
  expect(api.writes()).toHaveLength(2)
})

test("what turned 7 days old with the app open and no connection is told as not sent, once and by its game", async () => {
  await leave()
  let isOnline = false
  const api = openApp(() => (isOnline ? accepted() : Promise.reject(new TypeError("Failed to fetch"))))
  await screen.findByText("Sem conexão · 1 lance para enviar")
  const day = shortDay(new Date().toISOString())
  vi.setSystemTime(Date.now() + 8 * 24 * 60 * 60 * 1000)
  isOnline = true
  act(() => void window.dispatchEvent(new Event("online")))

  expect(await screen.findByText(`1 lance do jogo de ${day} não foi enviado.`)).toBeDefined()
  expect(screen.queryByText("Lances enviados.")).toBeNull()
  await waitFor(() => expect(screen.queryByText(/para enviar/)).toBeNull())
  expect(api.writes()).toHaveLength(1)
})

test("says what did not go in, with the match read only for it", async () => {
  await leave()
  openApp(() => refusal(409, "match_not_running", "Essa partida já acabou."))

  expect(await screen.findByText("1 lance não entrou: a partida já tinha acabado. Gol de Ana.")).toBeDefined()
})

test("neither sends, nor tells, nor takes out what another account left", async () => {
  await leave("u2")
  await leave()
  const api = openApp(accepted)
  await waitFor(async () => expect(await pendingOf(ACCOUNT.user.id)).toBe(0))

  expect(api.writes()).toHaveLength(1)
  expect(screen.queryByRole("alert")).toBeNull()
  expect(await pendingOf("u2")).toBe(1)
})
