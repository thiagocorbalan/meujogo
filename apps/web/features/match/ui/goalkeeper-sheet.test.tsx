import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { ChangeGoalkeeperRequest } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { expectChangeNotice, signInOnAnotherTab } from "../../access/test-support"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { lineupSinceStart } from "../../lineup/lineup-since-start"
import { offered } from "../../lineup/testing"
import { attendanceQuery } from "../../sessions/attendance-queries"
import { attendanceOf } from "../../sessions/test-support"
import { choose, loseConnection, openHeld, openLineup, openMenu, OUTSIDE, settle, tap } from "./lineup-testing"
import { button, changeElsewhere, matchWith, PLACE, PLAYERS } from "./testing"

const { KEEPER, ANA, CAIO } = PLAYERS
const { KIM, EVA, GIL } = OUTSIDE
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
const navigation = { ...PLACE, push: vi.fn(), replace: vi.fn(), back: vi.fn() }
vi.mock("next/navigation", () => ({
  useParams: () => navigation,
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegments: () => ["sessions", PLACE.sessionId, "matches", PLACE.matchId],
}))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2031, 0), toFake: ["Date", "performance"] })
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const { a, b } = matchWith([]).teams
const sent = (api: { writes: () => { body: unknown }[] }) => api.writes()[0]?.body as ChangeGoalkeeperRequest

test("asks which goal, and offers who can go to it, without the goalkeeper that waits for another team", async () => {
  await openLineup({ mode: "fixed" })
  await choose("Trocar goleiro")
  const goals = within(screen.getByRole("group", { name: "Qual gol?" })).getAllByRole("button")
  expect(goals.map(({ textContent }) => textContent)).toEqual(["Lado esquerdo", "Lado direito"])
  tap("Lado esquerdo")

  expect(screen.getByText("Sai Marcão")).toBeDefined()
  expect(offered()).toEqual({ Goleiros: ["Kim"], "Times esperando": ["EvaTime Preto"], "Linha em campo": ["Ana"] })
})

test.each([
  ["fixed", "Lado esquerdo", { side: "a" }, "Kim no gol do lado esquerdo."],
  ["per_team", "Time Amarelo", { teamId: a.id }, "Kim no gol do Time Amarelo."],
] as const)("with goalkeepers %s, the one who comes in takes the goal at once", async (mode, goal, slot, text) => {
  const api = await openLineup({ mode })
  await choose("Trocar goleiro")
  tap(goal)
  tap(/Kim$/)

  await screen.findByText(text)
  expect(button(/^Marcar gol de Kim/)).toBeDefined()
  expect(screen.queryByRole("button", { name: /^Marcar gol de Marcão/ })).toBeNull()
  await waitFor(() =>
    expect(sent(api)).toMatchObject({
      slot,
      outPlayerId: KEEPER.id,
      inPlayerId: KIM.id,
      match: { id: PLACE.matchId },
    })
  )
  expect(sent(api)).not.toHaveProperty("replacementPlayerId")
})

test("without network, somebody of the list that came with the match takes the goal", async () => {
  await loseConnection(await openLineup(), auth.getSession)
  await choose("Trocar goleiro")
  tap("Time Amarelo")
  tap(/Kim$/)

  expect(await screen.findByRole("button", { name: /^Marcar gol de Kim/ })).toBeDefined()
})

test("the list stays as it is once the goal was chosen, whatever the API answers meanwhile", async () => {
  const { answer, queryClient } = await openHeld("Trocar goleiro")
  tap("Time Amarelo")
  const shown = offered()
  answer(Response.json(attendanceOf({ players: [GIL] })))
  await waitFor(() =>
    expect(queryClient.getQueryData(attendanceQuery(PLACE.slug, PLACE.sessionId).queryKey)?.players).toHaveLength(1)
  )

  expect(offered()).toEqual(shown)
})

test("an empty goal takes somebody of a team that waits, without anybody to leave it", async () => {
  const api = await openLineup({ mode: "fixed" })
  await choose("Trocar goleiro")
  tap("Lado direito")
  expect(screen.queryByText(/^Sai /)).toBeNull()
  tap(/EvaTime Preto$/)

  await waitFor(() => expect(sent(api)).toMatchObject({ slot: { side: "b" }, inPlayerId: EVA.id }))
  expect(sent(api)).not.toHaveProperty("outPlayerId")
})

describe("somebody who leaves the line for the goal", () => {
  test("has their place taken by who can play in it", async () => {
    const api = await openLineup({ mode: "fixed" })
    await choose("Trocar goleiro")
    tap("Lado esquerdo")
    tap(/Ana$/)
    expect(screen.getByRole("heading", { name: "Quem entra na linha?" })).toBeDefined()
    expect(screen.getByText("Ana vai para o gol")).toBeDefined()
    expect(offered()).toEqual({ "Na fila": ["Gil"], "Times esperando": ["EvaTime Preto"] })
    tap(/Gil$/)

    await waitFor(() =>
      expect(sent(api)).toMatchObject({ outPlayerId: KEEPER.id, inPlayerId: ANA.id, replacementPlayerId: GIL.id })
    )
  })

  test("changes places with the teammate who was in the goal", async () => {
    const team = { teamId: a.id, enteredAtS: 0, leftAtS: null }
    const caio = { ...team, teamId: b.id, playerId: CAIO.id, role: "outfield" } as const
    const api = await openLineup({
      mode: "fixed",
      match: {
        teams: { a: { ...a, players: [{ ...ANA, role: "goalkeeper" }, { ...EVA, role: "outfield" }] }, b },
        people: [ANA, EVA, CAIO],
        participations: [
          { ...team, playerId: ANA.id, role: "goalkeeper" },
          { ...team, playerId: EVA.id, role: "outfield" },
          caio,
        ],
      },
    })
    await choose("Trocar goleiro")
    tap("Lado esquerdo")
    tap(/Eva$/)
    expect(offered()).toMatchObject({ "Do time": ["Ana"] })
    tap(/Ana$/)

    await waitFor(() =>
      expect(sent(api)).toMatchObject({ outPlayerId: ANA.id, inPlayerId: EVA.id, replacementPlayerId: ANA.id })
    )
  })

  test("can leave the team one short", async () => {
    const api = await openLineup({ mode: "fixed" })
    await choose("Trocar goleiro")
    tap("Lado esquerdo")
    tap(/Ana$/)
    tap(/^Ninguém/)

    await waitFor(() => expect(sent(api)).toMatchObject({ inPlayerId: ANA.id }))
    expect(sent(api)).not.toHaveProperty("replacementPlayerId")
  })
})

test("a goalkeeper changed on another device meanwhile is not taken out unseen", async () => {
  const api = await openLineup({ mode: "fixed" })
  await choose("Trocar goleiro")
  tap("Lado esquerdo")
  const line = a.players.filter(({ role }) => role === "outfield")
  const kimInGoal = { ...a, players: [{ ...KIM, role: "goalkeeper" as const }, ...line] }
  const teams = { a: kimInGoal, b }
  await changeElsewhere(api, matchWith([], { teams, ...lineupSinceStart(teams) }))
  await screen.findByRole("button", { name: /^Marcar gol de Kim/, hidden: true })
  tap(/EvaTime Preto$/)

  await screen.findByText("Troca de goleiro não foi registrada. O goleiro mudou. Confira e escolha de novo.")
  expect(api.writes()).toEqual([])
  tap("Lado esquerdo")
  expect(screen.getByText("Sai Kim")).toBeDefined()
})

test("reads nothing before the account is confirmed, even with everybody read before", async () => {
  const api = await openLineup({ mode: "fixed" })
  await choose("Trocar goleiro")
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  auth.getSession.mockResolvedValue({ data: null, error: { status: 429 } })
  const reads = api.reads().length
  await openMenu()
  fireEvent.click(screen.getByRole("menuitem", { name: "Trocar goleiro" }))

  await screen.findByRole("button", { name: "Tentar de novo" })
  expect(screen.queryByRole("heading", { name: "Quem vai para o gol?" })).toBeNull()
  expect(api.reads()).toHaveLength(reads)
})

test("a double tap on the first question does not answer the second one", async () => {
  const api = await openLineup({ mode: "fixed" })
  await choose("Trocar goleiro")
  tap("Lado esquerdo")
  fireEvent.click(button(/Ana$/))
  fireEvent.click(button(/Gil$/))
  settle()

  expect(screen.getByRole("heading", { name: "Quem entra na linha?" })).toBeDefined()
  expect(api.writes()).toEqual([])
})

test("is not taken as of who signed in on another tab from outside of the group", async () => {
  const api = await openLineup({ mode: "fixed" })
  await choose("Trocar goleiro")
  tap("Lado esquerdo")
  await signInOnAnotherTab({ ...api, ...auth })
  api.handlers["GET /groups"] = () => Response.json({ groups: [] })
  tap(/Kim$/)

  await expectChangeNotice()
  expect(api.writes()).toMatchObject([{ sender: ACCOUNT.user.id }])
})

test("is not offered in a game without goalkeepers", async () => {
  await openLineup({ mode: "none" })
  await openMenu()
  expect(screen.getByRole("menuitem", { name: "Substituir jogador" })).toBeDefined()
  expect(screen.queryByRole("menuitem", { name: "Trocar goleiro" })).toBeNull()
})

test("opened, has the focus on its question", async () => {
  await openLineup()
  await choose("Trocar goleiro")

  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Quem vai para o gol?" })))
})
