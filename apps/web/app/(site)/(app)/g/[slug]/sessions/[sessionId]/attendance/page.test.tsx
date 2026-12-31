import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { AttendanceResponse, GameSessionStatus, GroupRole, SessionTeam } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION } from "../../../../../../../../features/group-shell/testing"
import { FakeEventSource } from "../../../../../../../../features/live/test-support"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../../features/players/test-support"
import {
  attendanceOf,
  attendancePlayerOf,
  identityOf,
  matchOf,
  playedMatchOf,
  sessionOf,
  sessionTeamsOf,
  SESSIONS_PATH,
} from "../../../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "attendance"],
}))
vi.mock("../../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const session = sessionOf()
const PATH = `${SESSIONS_PATH}/${session.id}`
const PROMOTE = `POST ${PATH}/queue/promote`

const TEAM = { id: "44444444-4444-4444-8444-000000000001", name: "Time Amarelo", colorName: "Amarelo", colorHex: "#F2C200" }
const rodrigo = attendancePlayerOf({ name: "Rodrigo Ferraz", isMe: true, status: "confirmed", teamId: TEAM.id })
const igor = attendancePlayerOf({ name: "Igor", status: "queued", queuePosition: 1 })
const guga = attendancePlayerOf({ name: "Guga" })

const withSpot = attendanceOf({
  players: [rodrigo, igor, guga],
  openSpots: [{ team: TEAM, suggestedPlayerId: igor.id }],
  me: { playerId: rodrigo.id, answers: ["not_going", "injured"], answerDeadline: "2026-11-10T22:45:00.000Z" },
})

beforeEach(() => {
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  navigation.slug = SLUG
  navigation.sessionId = session.id
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function open(status: GameSessionStatus, role: GroupRole, attendance: AttendanceResponse = withSpot, teams: SessionTeam[] = []) {
  const api = stubApi({
    [`GET ${PATH}`]: () => Response.json({ ...session, status, teams }),
    [`GET ${PATH}/attendance`]: () => Response.json(attendance),
  })
  const queryClient = renderInGroup(<Page />, role)
  await screen.findByText(/de linha confirmado/)
  return { ...api, queryClient }
}

const rowOf = (name: string) => screen.getByText(name).closest<HTMLElement>('[data-slot="list-row"]')!
const chipOf = (name: string) => rowOf(name).querySelector('[data-slot="status-chip"]')?.textContent
const promote = () => screen.queryByRole("button", { name: "Colocar no time" })

describe("a team with an open spot", () => {
  test.each(["admin", "moderator"] as const)("the %s puts the first of the queue in it", async (role) => {
    const api = await open("drawn", role)
    let answer: (response: Response) => void = () => {}
    api.handlers[PROMOTE] = () => new Promise((resolve) => (answer = resolve))
    expect(screen.getByText("Abriu uma vaga no Time Amarelo.")).toBeDefined()
    expect(screen.getByText("Igor é o 1º da fila.")).toBeDefined()
    const button = promote()!
    button.focus()
    fireEvent.click(button)
    fireEvent.click(button)

    await waitFor(() => expect(chipOf("Igor")).toBe("Confirmado"))
    await waitFor(() => expect(api.writes()).toEqual([{ route: PROMOTE, body: { playerId: igor.id, teamId: TEAM.id } }]))
    const placed = { ...igor, status: "confirmed" as const, queuePosition: null, teamId: TEAM.id }
    answer(Response.json({ ...withSpot, players: [rodrigo, placed, guga], openSpots: [] }))
    await waitFor(() => expect(promote()).toBeNull())
    expect(screen.queryByText("Abriu uma vaga no Time Amarelo.")).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Lista de presença" }))
  })

  test("a spot that goes away takes no focus that is somewhere else", async () => {
    const { queryClient } = await open("drawn", "admin")
    const back = screen.getByRole("button", { name: "Voltar" })
    back.focus()
    act(() => {
      queryClient.setQueryData(["groups", SLUG, "sessions", "attendance", session.id], { ...withSpot, openSpots: [] })
    })

    await waitFor(() => expect(promote()).toBeNull())
    expect(document.activeElement).toBe(back)
  })

  test("the player sees it, and has no action", async () => {
    await open("drawn", "player")

    expect(screen.getByText("Igor é o 1º da fila.")).toBeDefined()
    expect(promote()).toBeNull()
  })

  test("has nobody to suggest when the queue is empty", async () => {
    await open("drawn", "admin", { ...withSpot, openSpots: [{ team: TEAM, suggestedPlayerId: null }] })

    expect(screen.getByText("Abriu uma vaga no Time Amarelo.")).toBeDefined()
    expect(promote()).toBeNull()
  })

  test("a spot that somebody else filled gives the player back to the queue", async () => {
    const api = await open("drawn", "admin")
    api.handlers[PROMOTE] = () => refusal(409, "no_open_spot", "Esse time já está completo.")
    fireEvent.click(promote()!)

    expect(await screen.findByText("Esse time já está completo.")).toBeDefined()
    await waitFor(() => expect(chipOf("Igor")).toBe("1º na fila"))
  })
})

describe("after the draw", () => {
  test("the hero counts the teams of the draw, and nobody is missing for another", async () => {
    const counter = { ...withSpot.counter, teamCount: 2, missingForNextTeam: null }
    await open("drawn", "admin", { ...withSpot, counter }, sessionTeamsOf([identityOf("Rodrigo")], [identityOf("Bia")]))

    const text = document.querySelector('[data-slot="hero"]')?.textContent
    expect(text).toContain("2 times sorteados · 1 na fila")
    expect(text).not.toMatch(/falta|fechado/i)
    expect(screen.queryByRole("button", { name: "Sortear times" })).toBeNull()
  })

  test("who confirms is told of the queue, and waits in it", async () => {
    const api = await open("drawn", "admin")
    api.handlers[`PUT ${PATH}/attendance/${guga.id}`] = () => new Promise(() => {})
    fireEvent.click(within(rowOf("Guga")).getByRole("button"))
    const sheet = within(await screen.findByRole("dialog", { name: "Presença de Guga" }))
    expect(sheet.getByText("Vai para o fim da fila.")).toBeDefined()
    fireEvent.click(sheet.getByRole("button", { name: "Confirmado" }))

    await waitFor(() => expect(chipOf("Guga")).toBe("Na fila"))
  })

  test("the player still gives up", async () => {
    await open("drawn", "player")

    expect(screen.getByRole("button", { name: "Mudar" })).toBeDefined()
  })
})

describe("who gets there late", () => {
  const ARRIVED = "Guga chegou e foi para o fim da fila."

  async function confirmGuga(status: GameSessionStatus) {
    const { handlers } = await open(status, "moderator")
    const queued = { ...guga, status: "queued" as const, queuePosition: 2 }
    handlers[`PUT ${PATH}/attendance/${guga.id}`] = () =>
      Response.json({ ...withSpot, players: [rodrigo, igor, queued] })
    fireEvent.click(within(rowOf("Guga")).getByRole("button"))
    const sheet = within(await screen.findByRole("dialog", { name: "Presença de Guga" }))
    fireEvent.click(sheet.getByRole("button", { name: "Confirmado" }))
    await waitFor(() => expect(chipOf("Guga")).toBe("2º na fila"))
  }

  test("goes to the end of the queue, and a notice says so", async () => {
    await confirmGuga("in_progress")
    expect(await screen.findByText(ARRIVED)).toBeDefined()
  })

  test("is not late before the first match", async () => {
    await confirmGuga("drawn")
    expect(screen.queryByText(ARRIVED)).toBeNull()
  })
})

describe("only reading", () => {
  test("the player, once the game started", async () => {
    await open("in_progress", "player", { ...withSpot, me: { ...withSpot.me!, answers: [] } })

    expect(screen.getByText("Você vai jogar")).toBeDefined()
    expect(screen.queryByRole("button", { name: "Mudar" })).toBeNull()
  })

  test("who runs a game in progress does not take who is in a team out of it here", async () => {
    await open("in_progress", "admin")

    expect(within(rowOf("Rodrigo Ferraz")).queryByRole("button")).toBeNull()
    expect(within(rowOf("Guga")).getByRole("button")).toBeDefined()
  })

  test.each(["canceled", "closed", "voided"] as const)("everybody, in a game that is %s", async (status) => {
    await open(status, "admin")

    expect(screen.getAllByText(/^(Rodrigo Ferraz|Igor|Guga)$/)).toHaveLength(3)
    expect(within(rowOf("Guga")).queryByRole("button")).toBeNull()
    expect(promote()).toBeNull()
    expect(document.querySelector('[data-slot="hero"]')?.textContent).not.toContain("faltam")
    expect(screen.queryByText("Este jogo foi cancelado.") !== null).toBe(status === "canceled")
  })
})

describe("the screen", () => {
  test("is pushed over the game, and goes back to it", async () => {
    await open("drawn", "player")

    expect(screen.getByRole("heading", { level: 1, name: "Presença" })).toBeDefined()
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }))
    expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/sessions/${session.id}`)
  })

  test("a game that is not of this group is not found", async () => {
    stubApi({
      [`GET ${PATH}`]: () => refusal(404, "not_found", "Não encontramos."),
    })
    renderInGroup(<Page />, "player")

    expect(await screen.findByText("Não encontramos esse jogo.")).toBeDefined()
  })
})

describe("while a match is played", () => {
  const kim = attendancePlayerOf({ name: "Kim", status: "confirmed", position: "goalkeeper" })
  const players = [igor, kim]
  const [a, b] = sessionTeamsOf([], []) as [SessionTeam, SessionTeam]
  const kimInGoal = matchOf({
    teams: { a: { ...a, players: [{ ...kim, role: "goalkeeper" }] }, b: { ...b, players: [] } },
  })
  const MATCH = `GET ${PATH}/matches/${kimInGoal.id}`

  async function openPlaying() {
    const matches = [playedMatchOf({ id: kimInGoal.id, status: "in_progress" })]
    const api = stubApi({
      [`GET ${PATH}`]: () => Response.json({ ...session, status: "in_progress", matches }),
      [`GET ${PATH}/attendance`]: () => Response.json(attendanceOf({ players })),
      [MATCH]: () => Response.json(kimInGoal),
    })
    renderInGroup(<Page />, "moderator")
    await screen.findByText("Kim")
    return api
  }

  test("who is on the field has nothing to change here, and who waits does", async () => {
    await openPlaying()

    await waitFor(() => expect(within(rowOf("Kim")).queryByRole("button")).toBeNull())
    expect(within(rowOf("Igor")).getByRole("button")).toBeDefined()
  })

  test("who had just come in stays, and the reason of the API is told", async () => {
    const api = await openPlaying()
    api.handlers[`PUT ${PATH}/attendance/${igor.id}`] = () =>
      refusal(409, "invalid_transition", "Isso não dá mais para fazer neste jogo.")
    fireEvent.click(within(rowOf("Igor")).getByRole("button"))
    fireEvent.click(await screen.findByRole("button", { name: "Não vai" }))

    expect(await screen.findByText("Isso não dá mais para fazer neste jogo.")).toBeDefined()
    expect(screen.getByText("A presença de Igor não mudou.")).toBeDefined()
  })
})

test("what others answer shows without reloading", async () => {
  const api = await open("in_progress", "admin")
  await waitFor(() => expect(FakeEventSource.open).toHaveLength(1))
  api.handlers[`GET ${PATH}/attendance`] = () =>
    Response.json(attendanceOf({ players: [attendancePlayerOf({ name: "Chegou Agora", status: "queued" })] }))
  FakeEventSource.last.update({ changes: ["attendance"] })

  expect(await screen.findByText("Chegou Agora")).toBeDefined()
  expect(FakeEventSource.opened).toHaveLength(1)
})
