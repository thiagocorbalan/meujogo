import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { GroupRole, Session, SessionMatch } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION } from "../../../../../../../features/group-shell/testing"
import { FakeEventSource } from "../../../../../../../features/live/test-support"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import {
  attendanceOf,
  attendancePlayerOf,
  currentOf,
  identityOf,
  sessionOf,
  sessionTeamsOf,
  SESSIONS_PATH,
} from "../../../../../../../features/sessions/test-support"
import { comeBackToTab, expectChangeNotice, settle, signInOnAnotherTab } from "../../../../../../../features/access/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const session = sessionOf()
const GET = `GET ${SESSIONS_PATH}/${session.id}`
const ATTENDANCE = `GET ${SESSIONS_PATH}/${session.id}/attendance`
const CANCEL = `POST ${SESSIONS_PATH}/${session.id}/cancel`
const CURRENT_KEY = ["groups", SLUG, "sessions", "current"]

const scrollTo = vi.fn()
const stillSignedIn = { data: SESSION, error: null }

beforeEach(() => {
  auth.getSession.mockResolvedValue(stillSignedIn)
  navigation.slug = SLUG
  navigation.sessionId = session.id
  vi.stubGlobal("scrollTo", scrollTo)
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function render(answer: () => Response | Promise<Response>, role: GroupRole = "admin") {
  const api = stubApi({ [GET]: answer, [ATTENDANCE]: () => Response.json(attendanceOf()) })
  const queryClient = renderInGroup(<Page />, role)
  return { api, queryClient }
}

async function open(fields: Partial<Session> = {}, role?: GroupRole) {
  const rendered = render(() => Response.json({ ...session, ...fields }), role)
  await screen.findByText("Terça, 10/11")
  return rendered
}

const cancelButton = () => screen.queryByRole("button", { name: "Cancelar o jogo" })
const valueOf = (label: string) => screen.getByText(label).nextElementSibling?.textContent

async function askToCancel() {
  const button = screen.getByRole("button", { name: "Cancelar o jogo" })
  button.focus()
  fireEvent.click(button)
  return within(await screen.findByRole("alertdialog", { name: "Cancelar o jogo de terça?" }))
}

describe("what the game shows", () => {
  test("when and where, with the way there", async () => {
    await open()

    expect(screen.getByText("20h")).toBeDefined()
    expect(screen.getByText("Arena Vila Madalena")).toBeDefined()
    expect(screen.getByText("Rua Girassol, 584")).toBeDefined()
    const wayThere = screen.getByRole("link", { name: "Como chegar" })
    expect([wayThere.getAttribute("href"), wayThere.getAttribute("rel")]).toEqual([
      "https://maps.app.goo.gl/7kQ2",
      "noopener noreferrer",
    ])
  })

  test("a court without a name, an address nor a link", async () => {
    await open({ venue: { ...session.venue, name: null, address: null, mapsUrl: null } })

    expect(screen.getByText("Quadra sem nome")).toBeDefined()
    expect(screen.queryByRole("link", { name: "Como chegar" })).toBeNull()
  })

  test("the settings that the game copied", async () => {
    await open()

    const rows = screen.getAllByRole("term").map((term) => [term.textContent, term.nextElementSibling?.textContent])
    expect(rows).toEqual([
      ["Partidas planejadas", "6"],
      ["Duração do jogo", "75 min"],
      ["Duração da partida", "10 min"],
      ["Tempo de troca", "2 min"],
      ["Jogadores de linha por time", "5"],
      ["Máximo de times", "3"],
      ["Como funciona o gol", "Um por time"],
      ["Quem fica depois da 2ª partida", "Vencedor fica"],
      ["Quem sobra", "Só substituição"],
      ["Modo do sorteio", "Equilibrado"],
      ["Marcar assistência", "Desligado"],
      ["Fator K", "32"],
    ])
  })

  test("the time between matches when it is off", async () => {
    await open({ config: { ...session.config, changeoverEnabled: false } })

    expect(valueOf("Tempo de troca")).toBe("Desligado")
  })

  test("stays in the tab Jogo", async () => {
    await open()

    expect(screen.getByRole("heading", { level: 1, name: "Jogo" })).toBeDefined()
    expect(screen.getByRole("link", { name: "Jogo" }).getAttribute("aria-current")).toBe("page")
  })
})

describe("RN-142: who can cancel, and until when", () => {
  test.each([
    ["owner", "preparing", true],
    ["admin", "preparing", true],
    ["admin", "drawn", true],
    ["moderator", "preparing", false],
    ["player", "preparing", false],
    ["admin", "in_progress", false],
    ["admin", "closed", false],
    ["admin", "canceled", false],
  ] as const)("the %s of a game that is %s: %s", async (role, status, canCancel) => {
    await open({ status }, role)

    expect(cancelButton() !== null).toBe(canCancel)
  })
})

describe("UC-06: scheduling another game", () => {
  const another = () => screen.queryByRole("link", { name: "Marcar outro jogo" })

  test.each([
    ["owner", "preparing", true],
    ["admin", "drawn", true],
    ["moderator", "preparing", true],
    ["moderator", "drawn", true],
    ["player", "preparing", false],
    ["admin", "in_progress", false],
    ["admin", "closed", false],
    ["admin", "canceled", false],
    ["admin", "voided", false],
  ] as const)("the %s in a game that is %s: %s", async (role, status, canSchedule) => {
    await open({ status }, role)

    expect(another()?.getAttribute("href") ?? null).toBe(canSchedule ? `/g/${SLUG}/sessions/new` : null)
  })
})

describe("the tab Jogo after a game that is over", () => {
  const readCurrent = (queryClient: { getQueryData: (key: string[]) => unknown }) => queryClient.getQueryData(CURRENT_KEY)

  test.each(["canceled", "closed", "voided"] as const)("forgets one that is %s, and reads it once", async (status) => {
    const { api, queryClient } = render(() => Response.json({ ...session, status }))
    queryClient.setQueryData(CURRENT_KEY, currentOf({ session }))
    await screen.findByText("Terça, 10/11")

    expect(readCurrent(queryClient)).toBeUndefined()
    expect(api.reads()).toHaveLength(1)
  })

  test("forgets one that the group does not have", async () => {
    const { queryClient } = render(() => refusal(404, "not_found", "Não encontramos."))
    queryClient.setQueryData(CURRENT_KEY, currentOf({ session }))
    await screen.findByText("Não encontramos esse jogo.")

    expect(readCurrent(queryClient)).toBeUndefined()
  })

  test("keeps one that is still open", async () => {
    const { queryClient } = render(() => Response.json(session))
    queryClient.setQueryData(CURRENT_KEY, currentOf({ session }))
    await screen.findByText("Terça, 10/11")

    expect(readCurrent(queryClient)).toBeDefined()
  })
})

describe("canceling", () => {
  test("sends nothing when somebody else signed in on another tab", async () => {
    const { api, queryClient } = await open()
    await signInOnAnotherTab({ queryClient, ...api, ...auth })
    const dialog = await askToCancel()
    fireEvent.click(dialog.getByRole("button", { name: "Cancelar o jogo" }))

    await expectChangeNotice("O jogo não foi cancelado.")
    expect(api.writes()).toEqual([])
  })

  test.each([
    ["a refusal", () => refusal(503, "session_busy", "Muita gente mexendo neste jogo agora. Tenta de novo.")],
    ["the end of the session", () => refusal(401, "unauthenticated", "Entre para continuar.")],
    ["no answer", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("%s that comes after somebody else signed in is not shown to them", async (_, answerLate) => {
    const { api, queryClient } = await open()
    await signInOnAnotherTab({ queryClient, ...api, ...auth })
    auth.getSession.mockResolvedValueOnce(stillSignedIn)
    let release = () => {}
    const released = new Promise<void>((resolve) => (release = resolve))
    api.handlers[CANCEL] = () => released.then(answerLate)
    const dialog = await askToCancel()
    fireEvent.click(dialog.getByRole("button", { name: "Cancelar o jogo" }))
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    await comeBackToTab(queryClient)
    await screen.findByText("Terça, 10/11")
    release()
    await act(settle)

    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.queryByText(/Tenta de novo|sessão acabou|Entre para|Sem conexão/)).toBeNull()
    expect(cancelButton()?.hasAttribute("disabled")).toBe(false)
  })

  test("only after the confirmation", async () => {
    const { api, queryClient } = await open()
    queryClient.setQueryData(CURRENT_KEY, currentOf({ session }))
    api.handlers[CANCEL] = () => Response.json({ ...session, status: "canceled" })
    const dialog = await askToCancel()
    expect(dialog.getByText("O jogo sai da agenda. Ninguém perde nada.")).toBeDefined()
    expect(api.writes()).toEqual([])
    fireEvent.click(dialog.getByRole("button", { name: "Cancelar o jogo" }))

    expect(await screen.findByText("Este jogo foi cancelado.")).toBeDefined()
    expect(api.writes().map(({ route }) => route)).toEqual([CANCEL])
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(cancelButton()).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("status")))
    expect(document.activeElement?.textContent).toContain("Este jogo foi cancelado.")
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith(0, 0)
    // Or the tab Jogo would lead back here.
    expect(queryClient.getQueryData(CURRENT_KEY)).toBeUndefined()
  })

  test("giving up changes nothing, and gives the focus back", async () => {
    const { api } = await open()
    const dialog = await askToCancel()
    fireEvent.click(dialog.getByRole("button", { name: "Voltar" }))

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(cancelButton()))
    expect(scrollTo).not.toHaveBeenCalled()
    expect(api.writes()).toEqual([])
  })

  test("a failure stays in the question, to try again", async () => {
    const { api } = await open()
    const busy = "Muita gente mexendo neste jogo agora. Tenta de novo."
    api.handlers[CANCEL] = () => refusal(503, "session_busy", busy)
    const dialog = await askToCancel()
    fireEvent.click(dialog.getByRole("button", { name: "Cancelar o jogo" }))
    expect((await dialog.findByRole("alert")).textContent).toBe(busy)

    api.handlers[CANCEL] = () => Response.json({ ...session, status: "canceled" })
    fireEvent.click(dialog.getByRole("button", { name: "Cancelar o jogo" }))
    expect(await screen.findByText("Este jogo foi cancelado.")).toBeDefined()
  })

  test("a game that started on another device is refused, and the screen reads it again", async () => {
    const { api } = await open()
    api.handlers[CANCEL] = () => refusal(409, "session_already_started", "O jogo já começou.")
    const dialog = await askToCancel()
    api.handlers[GET] = () => Response.json({ ...session, status: "in_progress" })
    fireEvent.click(dialog.getByRole("button", { name: "Cancelar o jogo" }))

    expect(await screen.findByText("O jogo já começou.")).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    await waitFor(() => expect(cancelButton()).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })))
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith(0, 0)
  })
})

describe("the other states", () => {
  test("a canceled game says so", async () => {
    await open({ status: "canceled" }, "player")

    expect(screen.getByRole("status").textContent).toContain("Este jogo foi cancelado.")
  })

  test("opening a canceled game moves neither the page nor the focus", async () => {
    await open({ status: "canceled" })

    expect(scrollTo).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(document.body)
  })

  test("a game that is not of this group is not found", async () => {
    render(() => refusal(404, "not_found", "Não encontramos."))

    expect(await screen.findByRole("heading", { level: 2, name: "Não encontramos esse jogo." })).toBeDefined()
    expect(screen.getByRole("link", { name: "Ir para a aba Jogo" }).getAttribute("href")).toBe(`/g/${SLUG}/game`)
  })

  test("says that it is loading", async () => {
    render(() => new Promise(() => {}))

    expect(await screen.findByRole("status", { name: "Carregando o jogo" })).toBeDefined()
  })

  test("offers a new try when it cannot be read", async () => {
    const { api } = render(() => refusal(403, "forbidden", "Você não pode fazer isso."))
    const retry = await screen.findByRole("button", { name: "Tentar de novo" })
    api.handlers[GET] = () => Response.json(session)
    fireEvent.click(retry)

    expect(await screen.findByText("Terça, 10/11")).toBeDefined()
  })
})

describe("a game in progress", () => {
  const teams = sessionTeamsOf([], [])
  const [yellow, red] = teams.map(({ id }) => id) as [string, string]
  const matchIn = (number: number, status: SessionMatch["status"]): SessionMatch => ({
    id: `77777777-7777-4777-8777-${String(number).padStart(12, "0")}`,
    number,
    status,
    teamAId: yellow,
    teamBId: red,
    advancingTeamId: null,
    score: { a: 0, b: 0 },
  })
  const between = {
    status: "in_progress" as const,
    teams,
    matches: [matchIn(1, "finished")],
    changeover: { lastFinishedAt: "2026-11-10T23:10:00.000Z", serverNow: "2026-11-10T23:10:18.000Z" },
  }

  const hero = () => document.querySelector('[data-slot="hero"]')?.textContent

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.UTC(2031, 0), toFake: ["Date", "performance"] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  test.each([
    ["admin", "in_progress", "Partida 1 em andamento"],
    ["player", "awaiting_tiebreak", "Partida 1 empatada. Falta escolher quem fica."],
  ] as const)("leads the %s to the match that is %s", async (role, status, text) => {
    await open({ status: "in_progress", teams, matches: [matchIn(1, status)] }, role)

    expect(hero()).toContain(text)
    fireEvent.click(screen.getByRole("button", { name: "Ver ao vivo" }))
    expect(navigation.push).toHaveBeenCalledWith(
      `/g/${SLUG}/sessions/${session.id}/matches/${matchIn(1, status).id}`
    )
  })

  test("CA12: between matches, counts the changeover by the clock of the server, until it is over", async () => {
    await open(between)
    expect(hero()).toContain("Troca 1:42")
    expect(screen.queryByRole("button", { name: "Ver ao vivo" })).toBeNull()

    vi.setSystemTime(Date.UTC(2001, 0))
    vi.advanceTimersByTime(100_000)
    await waitFor(() => expect(hero()).toContain("Troca 0:02"))
    vi.advanceTimersByTime(2_000)
    await waitFor(() => expect(hero()).not.toContain("Troca"))
  })

  test("UC-22: shows how far the night is, its matches and its table, to any member", async () => {
    const won = { ...matchIn(1, "finished"), score: { a: 0, b: 2 } }
    const drawn = { ...matchIn(2, "finished"), score: { a: 1, b: 1 }, advancingTeamId: red }
    await open({ status: "in_progress", teams, matches: [won, drawn, matchIn(3, "in_progress")] }, "player")

    expect(hero()).toContain("2 de 6partidas jogadas")
    expect(hero()).toContain("Ao vivo")
    const progress = screen.getByRole("progressbar", { name: "Partidas jogadas" })
    expect([progress.getAttribute("aria-valuenow"), progress.getAttribute("aria-valuemax")]).toEqual(["2", "6"])
    const matches = within(screen.getByRole("heading", { name: "Partidas" }).closest("section")!).getAllByRole("listitem")
    expect(matches).toHaveLength(6)
    expect(matches[1]?.textContent).toBe("2Amarelo1 × 1VermelhoEmpate · Vermelho ficou")
    const [, first] = within(screen.getByRole("table", { name: "Classificação" })).getAllByRole("row")
    expect(first?.textContent).toBe("11º lugarVermelho4211" + "0+2")
    expect(screen.getByRole("link", { name: "Presença e fila" }).getAttribute("href")).toBe(
      `/g/${SLUG}/sessions/${session.id}/attendance`
    )
  })

  test("a game that could not be read on waking up is read when the connection is back", async () => {
    const { api } = await open(between)
    const tell = (event: string) => act(() => window.dispatchEvent(new Event(event)))
    tell("offline")
    api.handlers[GET] = () =>
      Response.json({ ...session, ...between, matches: [matchIn(1, "finished"), matchIn(2, "in_progress")], changeover: null })
    tell("online")

    await waitFor(() => expect(hero()).toContain("Partida 2 em andamento"))
  })

  test("CA12: without a changeover, or with one of no time, shows none", async () => {
    await open({ ...between, changeover: null })
    expect(hero()).not.toContain("Troca")
    cleanup()
    await open({ ...between, config: { ...session.config, changeoverMin: 0 } })
    expect(hero()).not.toContain("Troca")
  })
})

describe("with the teams drawn", () => {
  const ana = identityOf("Ana")
  const bia = identityOf("Bia")
  const caio = identityOf("Caio")
  const enzo = identityOf("Enzo")
  const igor = identityOf("Igor", { type: "guest" })
  const drawn = { status: "drawn" as const, teams: sessionTeamsOf([ana, bia], [caio]), queue: [enzo, igor] }
  const REOPEN = `POST ${SESSIONS_PATH}/${session.id}/reopen`
  const GAME_PATH = `/g/${SLUG}/sessions/${session.id}`

  const sectionOf = (name: string) => screen.getByRole("heading", { name }).closest("section")!
  const rowsIn = (name: string) =>
    [...sectionOf(name).querySelectorAll('[data-slot="list-row"]')].map((row) => row.textContent)
  const hero = () => document.querySelector('[data-slot="hero"]')?.textContent
  const linkTo = (name: string) => screen.queryByRole("link", { name })?.getAttribute("href")

  async function askToReopen() {
    const button = screen.getByRole("button", { name: "Reabrir presença" })
    button.focus()
    fireEvent.click(button)
    return within(await screen.findByRole("alertdialog", { name: "Reabrir a presença?" }))
  }

  test("shows each team, and the queue in its order", async () => {
    await open(drawn)

    expect(rowsIn("Time Amarelo")).toEqual([expect.stringContaining("Ana"), expect.stringContaining("Bia")])
    expect(rowsIn("Time Vermelho")).toEqual([expect.stringContaining("Caio")])
    expect(rowsIn("Fila · 2")).toEqual([
      expect.stringMatching(/Enzo.*ELO 1200$/),
      expect.stringMatching(/Igor.*Convidado · ELO 1200$/),
    ])
    expect(await screen.findByText("Goleiros")).toBeDefined()
    expect(hero()).toBe("2times sorteados3 de linha · 2 na filaGoleiros 1/3Preparar a 1ª partida")
    expect(document.querySelectorAll('[data-slot="hero"]')).toHaveLength(1)
  })

  test("without a queue, does not mention one", async () => {
    await open({ ...drawn, queue: [] })

    expect(screen.queryByText(/[Ff]ila/)).toBeNull()
  })

  test.each([
    ["the team", { teams: sessionTeamsOf([ana, bia], [{ ...caio, isMe: true }]) }, "Você está no Time Vermelho"],
    ["the place in the queue", { queue: [enzo, { ...igor, isMe: true }] }, "Você é o 2º na fila"],
  ])("tells the player %s", async (_, fields, text) => {
    await open({ ...drawn, ...fields }, "player")

    expect(hero()).toContain(text)
  })

  test.each(["owner", "admin", "moderator"] as const)("does not tell the %s where they play", async (role) => {
    await open({ ...drawn, teams: sessionTeamsOf([ana, bia], [{ ...caio, isMe: true }]) }, role)

    expect(screen.queryByText(/^Você est/)).toBeNull()
  })

  test("tells nothing to who is not in the game", async () => {
    await open(drawn, "player")

    expect(screen.queryByText(/^Você/)).toBeNull()
  })

  test.each([
    ["owner", true],
    ["admin", true],
    ["moderator", true],
    ["player", false],
  ] as const)("the %s who can change the teams: %s", async (role, canChange) => {
    await open(drawn, role)

    expect(linkTo("Ver a presença")).toBe(`${GAME_PATH}/attendance`)
    expect(linkTo("Ressortear")).toBe(canChange ? `${GAME_PATH}/draw` : undefined)
    expect(screen.queryByRole("button", { name: "Reabrir presença" }) !== null).toBe(canChange)
    const prepare = screen.queryByRole("button", { name: "Preparar a 1ª partida" })
    expect(prepare !== null).toBe(canChange)
    if (prepare) fireEvent.click(prepare)
    expect(navigation.push.mock.calls).toEqual(canChange ? [[`${GAME_PATH}/setup`]] : [])
  })

  test("a spot that opened is filled from here", async () => {
    const { api } = render(() => Response.json({ ...session, ...drawn }))
    const queued = attendancePlayerOf({ id: enzo.id, name: "Enzo", status: "queued", queuePosition: 1 })
    const [, short] = drawn.teams
    const { id, name, colorName, colorHex } = short!
    api.handlers[ATTENDANCE] = () =>
      Response.json(attendanceOf({ players: [queued], openSpots: [{ team: { id, name, colorName, colorHex }, suggestedPlayerId: enzo.id }] }))
    const promote = await screen.findByRole("button", { name: "Colocar no time" })
    api.handlers[`POST ${SESSIONS_PATH}/${session.id}/queue/promote`] = () =>
      Response.json(attendanceOf({ players: [{ ...queued, status: "confirmed", queuePosition: null }] }))
    api.handlers[GET] = () =>
      Response.json({ ...session, ...drawn, teams: sessionTeamsOf([ana, bia], [caio, enzo]), queue: [igor] })
    promote.focus()
    fireEvent.click(promote)

    await waitFor(() => expect(rowsIn("Time Vermelho")).toHaveLength(2))
    expect(rowsIn("Fila · 1")).toEqual([expect.stringContaining("Igor")])
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Times" }))
  })

  test("an attendance that cannot be read says so and offers a new try, with the teams still there", async () => {
    const { api } = render(() => Response.json({ ...session, ...drawn }))
    api.handlers[ATTENDANCE] = () => refusal(403, "forbidden", "Você não pode fazer isso.")
    const failure = within(await screen.findByRole("alert"))
    expect(screen.getByRole("heading", { name: "Time Amarelo" })).toBeDefined()

    api.handlers[ATTENDANCE] = () => Response.json(attendanceOf())
    fireEvent.click(failure.getByRole("button", { name: "Tentar de novo" }))
    expect(await screen.findByText("Goleiros")).toBeDefined()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("RN-046: reopening discards the teams, only after the confirmation", async () => {
    const { api, queryClient } = await open(drawn)
    queryClient.setQueryData(CURRENT_KEY, currentOf({ session: { ...session, ...drawn } }))
    api.handlers[REOPEN] = () => Response.json(session)
    api.handlers[GET] = () => Response.json(session)
    const question = await askToReopen()
    expect(question.getByText("Os times sorteados são descartados. Depois é sortear de novo.")).toBeDefined()
    expect(api.writes()).toEqual([])
    fireEvent.click(question.getByRole("button", { name: "Reabrir" }))

    expect(await screen.findByRole("button", { name: "Sortear times" })).toBeDefined()
    expect(api.writes().map(({ route }) => route)).toEqual([REOPEN])
    expect(screen.queryByRole("heading", { name: "Time Amarelo" })).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })))
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
    expect(queryClient.getQueryState(CURRENT_KEY)?.isInvalidated).toBe(true)
  })

  test("giving up of reopening changes nothing, and gives the focus back", async () => {
    const { api } = await open(drawn)
    const question = await askToReopen()
    fireEvent.click(question.getByRole("button", { name: "Cancelar" }))

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Reabrir presença" }))
    expect(api.writes()).toEqual([])
  })

  test("a failure to reopen stays in the question", async () => {
    const { api } = await open(drawn)
    api.handlers[REOPEN] = () => refusal(503, "session_busy", "Muita gente mexendo neste jogo agora. Tenta de novo.")
    const question = await askToReopen()
    fireEvent.click(question.getByRole("button", { name: "Reabrir" }))

    expect((await question.findByRole("alert")).textContent).toContain("Muita gente mexendo")
    expect(screen.getByText("Ana")).toBeDefined()
  })

  test("reopens nothing when somebody else signed in on another tab", async () => {
    const { api, queryClient } = await open(drawn)
    await signInOnAnotherTab({ queryClient, ...api, ...auth })
    const question = await askToReopen()
    fireEvent.click(question.getByRole("button", { name: "Reabrir" }))

    await expectChangeNotice("A presença não foi reaberta.")
    expect(api.writes()).toEqual([])
  })

  test("a match that started on another device is told, and the screen reads the game again", async () => {
    const { api } = await open(drawn)
    const locked = "A 1ª partida já começou. Os times estão definidos."
    api.handlers[REOPEN] = () => refusal(409, "teams_locked", locked)
    api.handlers[GET] = () => Response.json({ ...session, ...drawn, status: "in_progress" })
    const question = await askToReopen()
    fireEvent.click(question.getByRole("button", { name: "Reabrir" }))

    expect(await screen.findByText(locked)).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(screen.queryByRole("button", { name: "Reabrir presença" })).toBeNull()
  })
})

describe("what others do shows without reloading", () => {
  const teams = sessionTeamsOf([identityOf("Ana")], [identityOf("Caio")])
  const match: SessionMatch = {
    id: "77777777-7777-4777-8777-000000000001",
    number: 1,
    status: "in_progress",
    teamAId: teams[0]!.id,
    teamBId: teams[1]!.id,
    advancingTeamId: null,
    score: { a: 0, b: 0 },
  }
  const channelIsOpen = () => waitFor(() => expect(FakeEventSource.open).toHaveLength(1))

  test("an answer to the attendance", async () => {
    const { api } = await open()
    await channelIsOpen()
    expect(FakeEventSource.last.url).toContain(`${SESSIONS_PATH}/${session.id}/events`)
    api.handlers[ATTENDANCE] = () =>
      Response.json(attendanceOf({ players: [attendancePlayerOf({ name: "Igor Lima", status: "confirmed" })] }))
    FakeEventSource.last.update({ changes: ["attendance"] })

    expect(await screen.findByText("Igor Lima")).toBeDefined()
  })

  test("the draw, the start of the match and its goals, through the same channel", async () => {
    const { api } = await open({}, "player")
    await channelIsOpen()
    const serve = (fields: Partial<Session>) => (api.handlers[GET] = () => Response.json({ ...session, ...fields }))
    serve({ status: "drawn", teams })
    FakeEventSource.last.update({ changes: ["session", "attendance", "teams"] })
    expect(await screen.findByRole("heading", { name: "Time Amarelo" })).toBeDefined()

    serve({ status: "in_progress", teams, matches: [match] })
    FakeEventSource.last.update({ changes: ["session", "match"], matchId: match.id })
    expect(await screen.findByRole("button", { name: "Ver ao vivo" })).toBeDefined()

    serve({ status: "in_progress", teams, matches: [{ ...match, score: { a: 7, b: 0 } }] })
    FakeEventSource.last.update({ changes: ["match"], matchId: match.id })
    expect(await screen.findByText("7 × 0")).toBeDefined()
    expect(FakeEventSource.opened).toHaveLength(1)
  })
})
