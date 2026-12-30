import { useState, useSyncExternalStore } from "react"
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest"
import type { GroupRole, Match, MatchEvent, PauseRequest, RecordEventRequest, ResumeRequest, SessionMatch } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION } from "../../../../../../../../features/group-shell/testing"
import { FakeEventSource } from "../../../../../../../../features/live/test-support"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../../features/players/test-support"
import { later, matchOf as anyMatchOf, sessionOf, SESSIONS_PATH, sessionTeamsOf, signInAsMarta } from "../../../../../../../../features/sessions/test-support"
import { comeBackToTab, expectChangeNotice, signInOnAnotherTab } from "../../../../../../../../features/access/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({
  slug: "",
  sessionId: "",
  matchId: "",
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
}))
/** Next tells `useSearchParams` about `replaceState`; here it is the stub of the history that does. */
const addressListeners = new Set<() => void>()
function onAddressChange(listener: () => void) {
  addressListeners.add(listener)
  return () => addressListeners.delete(listener)
}
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => navigation,
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(onAddressChange, () => window.location.search)),
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "matches", navigation.matchId],
}))
vi.mock("../../../../../../../../lib/auth-client", () => ({ authClient: auth }))

type Player = Match["teams"]["a"]["players"][number]

const teams = sessionTeamsOf([], [], [])
const [yellow, red, black] = teams.map(({ id }) => id) as [string, string, string]
let listed = 0
const listedMatch = (a: string, b: string, score: SessionMatch["score"], fields: Partial<SessionMatch> = {}): SessionMatch => ({
  id: `77777777-7777-4777-8777-${String((listed += 1)).padStart(12, "0")}`,
  number: listed,
  status: "finished",
  teamAId: a,
  teamBId: b,
  advancingTeamId: null,
  score,
  ...fields,
})
/** The 4 matches of the validated screen. The last one is the open one. */
const session = sessionOf({
  status: "in_progress",
  teams,
  matches: [
    listedMatch(yellow, red, { a: 1, b: 1 }, { advancingTeamId: yellow }),
    listedMatch(yellow, black, { a: 0, b: 1 }),
    listedMatch(black, red, { a: 1, b: 2 }),
    listedMatch(yellow, red, { a: 0, b: 0 }, { status: "in_progress" }),
  ],
})
const withAssists = sessionOf({ ...session, config: { ...session.config, assistsEnabled: true } })
const match = anyMatchOf()
/** Always the same players. */
const matchOf = (fields: Partial<Match> = {}) => ({ ...match, ...fields })
const PATH = `${SESSIONS_PATH}/${session.id}/matches/${match.id}`
const GET = `GET ${PATH}`
const PAUSE = `POST ${PATH}/pause`
const RESUME = `POST ${PATH}/resume`
const FINISH = `POST ${PATH}/finish`
const EVENTS = `POST ${PATH}/events`
const GET_SESSION = `GET ${SESSIONS_PATH}/${session.id}`
const GAME_PATH = `/g/${SLUG}/sessions/${session.id}`
const PAUSE_ID = "88888888-8888-4888-8888-000000000001"

const [keeper, ana] = match.teams.a.players as [Player, Player]
const [caio] = match.teams.b.players as [Player]
const teamOf = ({ id }: Player) => (id === caio.id ? match.teams.b.id : match.teams.a.id)

let recorded = 0
const eventOf = (player: Player) => ({
  id: `99999999-9999-4999-8999-${String((recorded += 1)).padStart(12, "0")}`,
  minuteS: 30 as number | null,
  teamId: teamOf(player),
  playerId: player.id,
  recordedByMe: true,
})
const goalOf = (player: Player, fields: Partial<Extract<MatchEvent, { type: "goal" }>> = {}): MatchEvent => ({
  ...eventOf(player),
  type: "goal",
  isPenalty: false,
  relatedPlayerId: null,
  ...fields,
})

/** `minute:second` of the match, by the clock of the server. */
const at = (time: string) => `2026-11-10T23:${time}.000Z`
const paused = (fields: Partial<Match> = {}) =>
  matchOf({ pauses: [{ clientEventId: PAUSE_ID, pausedAt: at("02:00"), resumedAt: null }], ...fields })
const resumed = matchOf({ pauses: [{ clientEventId: PAUSE_ID, pausedAt: at("02:00"), resumedAt: at("02:30") }] })
const overtime = { serverNow: at("12:00") }

beforeEach(() => {
  // The clock of the device is years ahead, and only the test moves it.
  vi.useFakeTimers({ now: Date.UTC(2031, 0), toFake: ["Date", "performance"] })
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  Object.assign(navigation, { slug: SLUG, sessionId: session.id, matchId: match.id })
  vi.stubGlobal("scrollTo", vi.fn())
  const replaceState = window.history.replaceState.bind(window.history)
  replaceState(null, "", "/")
  vi.spyOn(window.history, "replaceState").mockImplementation((...change) => {
    replaceState(...change)
    addressListeners.forEach((listener) => listener())
  })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function render(answer: () => Response | Promise<Response>, role: GroupRole = "admin", game = session) {
  const api = stubApi({ [GET]: answer, [GET_SESSION]: () => Response.json(game) })
  return { ...api, queryClient: renderInGroup(<Page />, role) }
}

async function open(fields: Partial<Match> = {}, role?: GroupRole, game = session) {
  const api = render(() => Response.json(matchOf(fields)), role, game)
  await screen.findByRole("timer")
  await screen.findByRole("heading", { name: /de 6$/ })
  settle()
  return api
}

const button = (name: string) => screen.getByRole("button", { name })
const panel = (team: string) => within(screen.getByRole("region", { name: team }))
const rowsOf = (team: string) =>
  panel(team)
    .getAllByRole("button")
    .map((row) => row.getAttribute("aria-label") ?? row.textContent)
const time = () => screen.getByRole("timer").textContent
const pass = (seconds: number) => vi.advanceTimersByTime(seconds * 1000)
/** What just showed up starts to take the taps. */
const settle = () => pass(0.5)
const showsTime = (text: string) => waitFor(() => expect(time()).toBe(text))
const isDisabled = (element: HTMLElement) =>
  element.hasAttribute("disabled") || element.getAttribute("aria-disabled") === "true"
type Api = ReturnType<typeof render>
const matchReads = (api: Api) => api.reads().filter(({ route }) => route === GET)
/** Everything that is on its way gets here, and to the screen. */
const settled = async (api: Api) => {
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
  await waitFor(() => expect(api.queryClient.isFetching() + api.queryClient.isMutating()).toBe(0), { timeout: 3000 })
}

async function askToFinish() {
  fireEvent.click(button("Encerrar partida"))
  return within(await screen.findByRole("alertdialog", { name: "Encerrar a partida 4?" }))
}

describe("what the match shows", () => {
  test("its number in the session, the day, the teams and the score", async () => {
    await open({ score: { a: 1, b: 2 } })

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Partida 4 de 6")
    expect(screen.getByText(/· terça$/)).toBeDefined()
    expect(screen.getByText("Ao vivo")).toBeDefined()
    expect(screen.getByLabelText("Time Amarelo 1, Time Vermelho 2")).toBeDefined()
  })

  test("who scored, with the minute and the mark of the penalty, and not who scored against", async () => {
    await open({
      events: [
        goalOf(ana, { minuteS: 61 }),
        goalOf(caio, { minuteS: 170, isPenalty: true }),
        goalOf(caio, { minuteS: null }),
        { ...eventOf(ana), type: "own_goal", relatedPlayerId: null },
      ],
      score: { a: 1, b: 3 },
    })

    expect(screen.getByText("Ana 2'")).toBeDefined()
    expect(screen.getByText("Caio 3' pen")).toBeDefined()
    expect(screen.getAllByText("Caio")).toHaveLength(2)
    expect(screen.queryByText(/Ana 1'/)).toBeNull()
  })

  test("to who operates, the players of each team in the order of the API", async () => {
    await open()

    expect(rowsOf("Amarelo")).toEqual(["Marcar gol de Marcão, goleiro", "Marcar gol de Ana"])
    expect(rowsOf("Vermelho")).toEqual(["Marcar gol de Caio"])
  })
})

describe("CA2 and CA7: the time", () => {
  test("follows the server, whatever the clock of the device says and becomes", async () => {
    await open()
    expect(time()).toBe("07:00")
    pass(5)
    await showsTime("06:55")

    vi.setSystemTime(Date.UTC(2001, 0))
    pass(5)
    await showsTime("06:50")
  })

  test("is the same on a device that opens later, with the pauses taken out", async () => {
    await open({
      serverNow: at("06:00"),
      pauses: [{ clientEventId: PAUSE_ID, pausedAt: at("01:00"), resumedAt: at("03:30") }],
    })

    expect(time()).toBe("06:30")
  })

  test("stands still while the match is paused", async () => {
    render(() => Response.json(paused()))
    expect(await screen.findByText("Pausado")).toBeDefined()
    pass(60)
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)))

    expect(time()).toBe("08:00")
  })

  test("stops at zero, and the match goes on", async () => {
    await open({ serverNow: at("09:58") })
    expect(screen.getByText("restantes")).toBeDefined()
    pass(3)

    expect(await screen.findByText("Acabou o tempo")).toBeDefined()
    expect(time()).toBe("00:00")
    expect(screen.getByText("Ao vivo")).toBeDefined()
  })
})

describe("CA7: waking up after 4 minutes with the clock of the browser stopped", () => {
  const awake = () => Response.json(matchOf({ serverNow: at("07:00") }))
  const wakeUp = () => act(() => window.dispatchEvent(new Event("visibilitychange")))
  const connection = (state: "online" | "offline") => act(() => window.dispatchEvent(new Event(state)))

  afterEach(() => connection("online"))

  test("with a connection, shows the time of the server", async () => {
    const api = await open()
    api.handlers[GET] = awake
    wakeUp()

    await showsTime("03:00")
  })

  test("without a connection, shows it as soon as the connection is back", async () => {
    const api = await open()
    connection("offline")
    api.handlers[GET] = () => Promise.reject(new TypeError("Failed to fetch"))
    wakeUp()
    const reading = () => api.queryClient.getQueryState(["groups", SLUG, "sessions", "match", session.id, match.id])
    await waitFor(() => expect(reading()?.status).toBe("error"), { timeout: 3000 })
    expect(time()).toBe("07:00")

    api.handlers[GET] = awake
    connection("online")
    await showsTime("03:00")
  })
})

describe("RN-072: pausing and resuming", () => {
  test("sends the second of the tap, and shows the match of the answer", async () => {
    const api = await open()
    const { response, answer } = later()
    api.handlers[PAUSE] = () => response
    pass(10)
    api.handlers[GET] = () => Response.json(matchOf({ serverNow: at("03:10") }))
    fireEvent.click(button("Pausar o cronômetro"))
    fireEvent.click(button("Retomar o cronômetro"))
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    const { playedS, clientEventId } = api.writes()[0]?.body as PauseRequest
    expect(playedS).toBe(190)
    answer(Response.json(paused({ serverNow: at("03:10"), pauses: [{ clientEventId, pausedAt: at("03:10"), resumedAt: null }] })))

    expect(await screen.findByText("Pausado")).toBeDefined()
    expect(time()).toBe("06:50")
    expect(api.writes()).toHaveLength(1)
  })

  test("resumes the pause of another device, with how long it took", async () => {
    const api = render(() => Response.json(paused()))
    await screen.findByText("Pausado")
    pass(15)
    api.handlers[GET] = () => Response.json(paused({ serverNow: at("03:15") }))
    api.handlers[RESUME] = () =>
      Response.json(
        matchOf({
          serverNow: at("03:15"),
          pauses: [{ clientEventId: PAUSE_ID, pausedAt: at("02:00"), resumedAt: at("03:15") }],
        })
      )
    fireEvent.click(button("Retomar o cronômetro"))

    expect(await screen.findByRole("button", { name: "Pausar o cronômetro" })).toBeDefined()
    expect(api.writes().map(({ body }) => body as ResumeRequest)).toEqual([
      { playedS: 120, clientEventId: PAUSE_ID, pausedForS: 75 },
    ])
  })

  test("after the phone slept, counts from the server and not from the match on the screen", async () => {
    const api = render(() => Response.json(paused()))
    await screen.findByText("Pausado")
    api.handlers[GET] = () => Response.json(paused({ serverNow: at("20:00") }))
    api.handlers[RESUME] = () => Response.json(matchOf())
    fireEvent.click(button("Retomar o cronômetro"))

    await waitFor(() => expect(api.writes()).toHaveLength(1))
    expect((api.writes()[0]?.body as ResumeRequest).pausedForS).toBe(18 * 60)
  })

  test("a pause that did not get there is repeated with the same id, and the next one has another", async () => {
    const api = await open()
    const idOf = (index: number) => (api.writes()[index]?.body as PauseRequest).clientEventId
    api.handlers[PAUSE] = () => Promise.reject(new TypeError("Failed to fetch"))
    fireEvent.click(button("Pausar o cronômetro"))
    expect((await screen.findByRole("alert")).textContent).toMatch(/Ficamos sem resposta/)
    await settled(api)

    const answered = matchOf()
    api.handlers[PAUSE] = ({ body }) => {
      const { clientEventId } = body as PauseRequest
      answered.pauses = [{ clientEventId, pausedAt: at("03:00"), resumedAt: at("03:00") }]
      api.handlers[GET] = () => Response.json(answered)
      return Response.json(answered)
    }
    pass(1)
    fireEvent.click(button("Pausar o cronômetro"))
    await waitFor(() => expect(api.writes()).toHaveLength(2))
    await settled(api)
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
    expect(idOf(1)).toBe(idOf(0))

    pass(1)
    fireEvent.click(button("Pausar o cronômetro"))
    await waitFor(() => expect(api.writes()).toHaveLength(3))
    expect(idOf(2)).not.toBe(idOf(1))
  })

  const lost = () => Promise.reject(new TypeError("Failed to fetch"))
  /** The next reads, which take a second to get here. */
  const readLater = (fields: Match) => () => {
    pass(1)
    return Response.json(fields)
  }

  test.each([
    ["pause", PAUSE, matchOf(), "Pausar o cronômetro", paused(), "Retomar o cronômetro"],
    ["resume", RESUME, paused(), "Retomar o cronômetro", resumed, "Pausar o cronômetro"],
  ] as const)("a %s whose answer got lost shows no failure once the match shows that it worked", async (_, route, before, tap, after, next) => {
    const api = await open(before)
    api.handlers[route] = () => {
      api.handlers[GET] = readLater(after)
      return lost()
    }
    fireEvent.click(button(tap))

    expect(await screen.findByRole("button", { name: next })).toBeDefined()
    await settled(api)
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
    expect(api.writes()).toHaveLength(1)
  })

  const badGateway = () => new Response(null, { status: 502 })
  test.each([
    ["pause", "without a connection", PAUSE, matchOf(), lost, "Pausar o cronômetro", paused(), "Retomar o cronômetro"],
    ["resume", "without a connection", RESUME, paused(), lost, "Retomar o cronômetro", resumed, "Pausar o cronômetro"],
    ["pause", "at a bad gateway", PAUSE, matchOf(), badGateway, "Pausar o cronômetro", paused(), "Retomar o cronômetro"],
  ] as const)("a %s lost %s says so until the next tap, which works", async (_, __, route, before, fail, tap, after, next) => {
    const api = await open(before)
    api.handlers[route] = () => {
      api.handlers[GET] = readLater(before)
      return fail()
    }
    const readsBefore = matchReads(api).length
    fireEvent.click(button(tap))
    // The one before the write and the one after its failure.
    await waitFor(() => expect(matchReads(api)).toHaveLength(readsBefore + 2))
    await waitFor(() => expect(api.queryClient.isFetching()).toBe(0))
    await settled(api)
    expect(screen.getByRole("alert").textContent).toMatch(/Ficamos sem resposta/)

    api.handlers[route] = () => {
      api.handlers[GET] = readLater(after)
      return Response.json(after)
    }
    fireEvent.click(button(tap))
    expect(await screen.findByRole("button", { name: next })).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
  })

  test("the connection that comes back without the pause does not take the failure away", async () => {
    const api = await open()
    act(() => window.dispatchEvent(new Event("offline")))
    api.handlers[GET] = lost
    fireEvent.click(button("Pausar o cronômetro"))
    expect((await screen.findByRole("alert", {}, { timeout: 3000 })).textContent).toMatch(/^A pausa não foi registrada\. Sem conexão/)
    await settled(api)

    api.handlers[GET] = readLater(matchOf({ serverNow: at("04:00") }))
    act(() => window.dispatchEvent(new Event("online")))
    await showsTime("06:00")
    expect(screen.getByRole("alert").textContent).toMatch(/^A pausa não foi registrada\. Sem conexão/)
  })

  test("a refusal of the API stays after the match is read again", async () => {
    const api = await open()
    api.handlers[PAUSE] = () => {
      api.handlers[GET] = readLater(matchOf({ serverNow: at("04:00") }))
      return refusal(400, "validation_failed", "Tempo de jogo inválido.")
    }
    fireEvent.click(button("Pausar o cronômetro"))
    await showsTime("06:00")

    expect(screen.getByRole("alert").textContent).toBe("A pausa não foi registrada. Tempo de jogo inválido.")
  })

  test("does not send what another device already did", async () => {
    const api = await open()
    api.handlers[GET] = () => Response.json(paused())
    fireEvent.click(button("Pausar o cronômetro"))

    expect(await screen.findByText("Pausado")).toBeDefined()
    expect(api.writes()).toEqual([])
  })

  test("a refusal says why, with the text of the API", async () => {
    const api = await open()
    api.handlers[PAUSE] = () => refusal(409, "match_not_running", "Essa partida já acabou.")
    fireEvent.click(button("Pausar o cronômetro"))

    expect((await screen.findByRole("alert")).textContent).toBe("A pausa não foi registrada. Essa partida já acabou.")
  })

  test("what one person changed is not stored for the next one", async () => {
    const api = await open()
    const { response, answer } = later()
    api.handlers[PAUSE] = () => response
    fireEvent.click(button("Pausar o cronômetro"))
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    await signInAsMarta(api.queryClient)
    answer(Response.json(paused()))
    await settled(api)

    expect(screen.queryByText("Pausado")).toBeNull()
  })
})

describe("the account that signs", () => {
  const tapAnd = (label: string) => () => fireEvent.click(button(label))
  const finish = async () => fireEvent.click((await askToFinish()).getByRole("button", { name: "Encerrar partida" }))

  test.each([
    ["the pause", matchOf(), tapAnd("Pausar o cronômetro"), "A pausa não foi registrada."],
    ["the resume", paused(), tapAnd("Retomar o cronômetro"), "A volta do cronômetro não foi registrada."],
    ["the end", matchOf(), finish, "A partida não foi encerrada."],
    ["a goal", matchOf(), tapAnd("Marcar gol de Ana"), "O lance não foi registrado."],
  ])("does not send %s when another one signed in, and says so without whose it was", async (_, fields, change, unsaved) => {
    const api = await open(fields)
    await signInOnAnotherTab({ ...api, ...auth })
    await change()

    await expectChangeNotice(unsaved)
    expect(api.writes()).toEqual([])
    expect(screen.getByLabelText("Time Amarelo 0, Time Vermelho 0")).toBeDefined()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  const goalAfterSleeping = () => {
    vi.setSystemTime(Date.now() + 240_000)
    tapAnd("Marcar gol de Ana")()
  }
  test.each([
    ["the pause", matchOf(), tapAnd("Pausar o cronômetro"), "A pausa não foi registrada."],
    ["the resume", paused(), tapAnd("Retomar o cronômetro"), "A volta do cronômetro não foi registrada."],
    ["a goal after the phone slept", matchOf(), goalAfterSleeping, "O lance não foi registrado."],
  ])("tells that %s was not sent when who signed in is not in the group", async (_, fields, change, unsaved) => {
    const api = await open(fields)
    await signInOnAnotherTab({ ...api, ...auth })
    api.handlers["GET /groups"] = () => Response.json({ groups: [] })
    api.handlers[GET] = () => refusal(404, "not_found", "Não encontramos.")
    change()

    await expectChangeNotice(unsaved)
    expect(screen.queryByText(/Não encontramos\./)).toBeNull()
    expect(api.writes()).toEqual([])
  })

  test("the goal on its way is neither on the score of who signed in nor told to them when it fails", async () => {
    const api = await open()
    await signInOnAnotherTab({ ...api, ...auth })
    auth.getSession.mockResolvedValueOnce({ data: SESSION, error: null })
    const { response, answer } = later()
    api.handlers[EVENTS] = () => response
    fireEvent.click(button("Marcar gol de Ana"))
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    await comeBackToTab(api.queryClient)

    expect(await screen.findByLabelText("Time Amarelo 0, Time Vermelho 0")).toBeDefined()
    await waitFor(() => expect(screen.queryByText(/Gol de Ana/)).toBeNull())
    answer(refusal(401, "unauthenticated", "Entre para continuar."))
    await settled(api)
    expect(screen.queryByText(/registrado|sessão acabou|Entre para/)).toBeNull()
  })

  test("another one that signs in while the match is read again sends nothing", async () => {
    const api = await open()
    const { response, answer } = later()
    api.handlers[GET] = () => response
    fireEvent.click(button("Pausar o cronômetro"))
    await waitFor(() => expect(matchReads(api)).toHaveLength(2))
    auth.getSession.mockResolvedValue({
      data: { ...SESSION, user: { ...SESSION.user, email: "marta@email.com" } },
      error: null,
    })
    answer(Response.json(matchOf()))
    await settled(api)

    expect(api.writes()).toEqual([])
  })
})

describe("RN-064 and RN-065: a goal with one tap", () => {
  const tapGoal = (name: string) => fireEvent.click(button(`Marcar gol de ${name}`))
  const scoreIs = (a: number, b: number) =>
    expect(screen.getByLabelText(`Time Amarelo ${String(a)}, Time Vermelho ${String(b)}`)).toBeDefined()
  const passTimers = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
  const asks = () => screen.queryByRole("region", { name: "Assistência de?" }) !== null

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.UTC(2031, 0), shouldAdvanceTime: true })
  })

  /** Answers each event as the API does, with the match that it leaves. */
  function takeEvents(api: Api) {
    const events: MatchEvent[] = []
    api.handlers[EVENTS] = ({ body }) => {
      const { type, clientEventId: id, playerId, playedS } = body as RecordEventRequest
      const player = [keeper, ana, caio].find((one) => one.id === playerId)!
      if (type === "goal") events.push(goalOf(player, { id, minuteS: playedS }))
      const goals = (teamId: string) => events.filter((event) => event.teamId === teamId).length
      const score = { a: goals(match.teams.a.id), b: goals(match.teams.b.id) }
      const answered = matchOf({ events: [...events], score, serverNow: new Date(Date.parse(at("03:00")) + (events.length + 1) * 1000).toISOString() })
      api.handlers[GET] = () => Response.json(answered)
      return Response.json(answered)
    }
    return events
  }

  test("goes up on the score before the API answers, and tells what was recorded", async () => {
    const api = await open()
    api.handlers[EVENTS] = () => new Promise(() => {})
    tapGoal("Caio")

    scoreIs(0, 1)
    expect(rowsOf("Vermelho")).toEqual(["Marcar gol de Caio, 1 gol na partida"])
    expect(await screen.findByText("Gol de Caio registrado")).toBeDefined()
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    expect(api.writes()[0]?.body).toMatchObject({ type: "goal", playerId: caio.id, isPenalty: false, playedS: 180, seenPauses: [] })
  })

  test("a second tap on the same player waits 1.8 s, and shows that it is locked", async () => {
    const api = await open()
    takeEvents(api)
    tapGoal("Caio")
    const row = () => button("Marcar gol de Caio, 1 gol na partida")
    expect(row().getAttribute("aria-disabled")).toBe("true")
    await passTimers(1700)
    fireEvent.click(row())
    scoreIs(0, 1)

    await passTimers(200)
    expect(row().getAttribute("aria-disabled")).toBeNull()
    fireEvent.click(row())
    scoreIs(0, 2)
  })

  test("asks for the assist only in the panel of who scored, among the teammates", async () => {
    const api = await open({}, "admin", withAssists)
    takeEvents(api)
    const ASSIST = "PUT " + PATH
    tapGoal("Ana")
    const step = panel("Assistência de?")
    expect(step.getAllByRole("button").map((one) => one.getAttribute("aria-label") ?? one.textContent)).toEqual([
      "Assistência de Marcão",
      "Sem assistência",
    ])
    expect(rowsOf("Vermelho")).toEqual(["Marcar gol de Caio"])

    await waitFor(() => expect(api.writes()).toHaveLength(1))
    const { clientEventId } = api.writes()[0]?.body as RecordEventRequest
    api.handlers[`${ASSIST}/events/${clientEventId}/assist`] = () =>
      Response.json(matchOf({ events: [goalOf(ana, { id: clientEventId, relatedPlayerId: keeper.id })], score: { a: 1, b: 0 }, serverNow: at("03:10") }))
    await passTimers(500)
    fireEvent.click(step.getByRole("button", { name: "Assistência de Marcão" }))
    expect(asks()).toBe(false)
    expect(await screen.findByText("Gol de Ana, assistência de Marcão")).toBeDefined()
    await waitFor(() => expect(api.writes()).toHaveLength(2))
    expect(api.writes()[1]?.body).toEqual({ assistPlayerId: keeper.id })
  })

  test("does not send the assist when another one signed in after the goal", async () => {
    const api = await open({}, "admin", withAssists)
    takeEvents(api)
    tapGoal("Ana")
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    await signInOnAnotherTab({ ...api, ...auth })
    await passTimers(600)
    fireEvent.click(button("Assistência de Marcão"))

    await expectChangeNotice("O lance não foi registrado.")
    expect(api.writes()).toHaveLength(1)
  })

  test("the second tap of a double one neither chooses the assist nor scores for who gave it", async () => {
    const api = await open({}, "admin", withAssists)
    takeEvents(api)
    tapGoal("Ana")
    await passTimers(300)
    fireEvent.click(button("Assistência de Marcão"))
    fireEvent.click(button("Sem assistência"))
    expect(asks()).toBe(true)

    await passTimers(300)
    fireEvent.click(button("Assistência de Marcão"))
    expect(asks()).toBe(false)
    await passTimers(300)
    const row = button("Marcar gol de Marcão, goleiro")
    expect(row.getAttribute("aria-disabled")).toBe("true")
    fireEvent.click(row)
    scoreIs(1, 0)

    await passTimers(300)
    expect(row.getAttribute("aria-disabled")).toBeNull()
    fireEvent.click(row)
    scoreIs(2, 0)
  })

  test("counts at once when the question went away by itself", async () => {
    const api = await open({}, "admin", withAssists)
    takeEvents(api)
    tapGoal("Ana")
    await passTimers(5001)
    fireEvent.click(button("Marcar gol de Marcão, goleiro"))

    scoreIs(2, 0)
  })

  test("counts at once when the tab opens", async () => {
    const api = await open()
    takeEvents(api)
    fireEvent.click(screen.getByRole("tab", { name: "Tabela" }))
    fireEvent.click(screen.getByRole("tab", { name: "Marcar" }))
    tapGoal("Caio")

    scoreIs(0, 1)
  })

  test("the question goes away after 5 s, without an assist", async () => {
    const api = await open({}, "admin", withAssists)
    takeEvents(api)
    tapGoal("Ana")
    await passTimers(4900)
    expect(asks()).toBe(true)
    await passTimers(200)

    expect(asks()).toBe(false)
    expect(api.writes()).toHaveLength(1)
  })

  test("a goal of the other team closes the question, and a tap on nobody too", async () => {
    const api = await open({}, "admin", withAssists)
    takeEvents(api)
    tapGoal("Ana")
    tapGoal("Caio")
    expect(asks()).toBe(false)
    scoreIs(1, 1)

    await passTimers(2000)
    fireEvent.click(button("Marcar gol de Ana, 1 gol na partida"))
    await passTimers(500)
    fireEvent.click(button("Sem assistência"))
    expect(asks()).toBe(false)
    scoreIs(2, 1)
  })

  test("keeps the focus of the keyboard in the panel that changes", async () => {
    const api = await open({}, "admin", withAssists)
    takeEvents(api)
    button("Marcar gol de Ana").focus()
    tapGoal("Ana")
    const side = () => document.activeElement?.contains(screen.getByRole("region", { name: /Assistência de|Amarelo/ }))
    expect(side()).toBe(true)
    button("Sem assistência").focus()
    await passTimers(500)
    fireEvent.click(button("Sem assistência"))

    expect(side()).toBe(true)
  })

  test("without assists in the group, or without a teammate, asks nothing", async () => {
    const api = await open()
    takeEvents(api)
    tapGoal("Ana")

    expect(asks()).toBe(false)
  })

  test("that did not get there leaves the score, with its question and its notice, and says why", async () => {
    const api = await open({}, "admin", withAssists)
    api.handlers[EVENTS] = () => Promise.reject(new TypeError("Failed to fetch"))
    tapGoal("Ana")

    expect((await screen.findByRole("alert")).textContent).toMatch(/Ficamos sem resposta/)
    scoreIs(0, 0)
    expect(asks()).toBe(false)
    await waitFor(() => expect(screen.queryByText("Gol de Ana registrado")).toBeNull())
  })
})

describe("RN-066 and RN-067: own goal and penalty", () => {
  const choose = async (question: string, player: string) => {
    const name = await within(await screen.findByRole("group", { name: question })).findByRole("button", { name: player })
    settle()
    fireEvent.click(name)
  }
  const never = () => new Promise<Response>(() => {})
  const sentBy = async (api: Api) => {
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    return api.writes()[0]?.body
  }

  test("the own goal goes to the other team, and asks for no assist", async () => {
    const api = await open({}, "admin", withAssists)
    api.handlers[EVENTS] = never
    fireEvent.click(button("Gol contra"))
    await choose("Quem fez contra?", "Ana")

    expect(screen.getByLabelText("Time Amarelo 0, Time Vermelho 1")).toBeDefined()
    expect(await screen.findByText("Gol contra de Ana registrado")).toBeDefined()
    expect(screen.queryByText("Assistência de?")).toBeNull()
    expect(await sentBy(api)).toMatchObject({ type: "own_goal", playerId: ana.id })
  })

  test.each([
    ["Gol", { type: "goal", isPenalty: true }, "Gol de pênalti de Caio registrado", 1],
    ["Defendido", { type: "missed_penalty", result: "saved" }, "Pênalti de Caio defendido", 0],
    ["Pra fora", { type: "missed_penalty", result: "off_target" }, "Pênalti de Caio pra fora", 0],
  ] as const)("the penalty that was \"%s\"", async (result, body, notice, goals) => {
    const api = await open({}, "admin", withAssists)
    api.handlers[EVENTS] = never
    fireEvent.click(button("Pênalti"))
    await choose("Quem bate?", "Caio")
    const row = await screen.findByRole("button", { name: result })
    pass(1)
    fireEvent.click(row)

    expect(await screen.findByText(notice)).toBeDefined()
    expect(screen.getByLabelText(`Time Amarelo 0, Time Vermelho ${String(goals)}`)).toBeDefined()
    expect(screen.queryByText("Assistência de?")).toBeNull()
    expect(await sentBy(api)).toMatchObject({ ...body, playerId: caio.id })
  })

  /** jsdom has no animations, and without them the sheet is gone at once. */
  const keepLeaving = () => {
    Element.prototype.getAnimations = () => [{ finished: new Promise(() => {}) } as unknown as Animation]
    onTestFinished(() => void Reflect.deleteProperty(Element.prototype, "getAnimations"))
  }

  test("one tap is one own goal, even with the sheet still on its way out", async () => {
    keepLeaving()
    const api = await open()
    api.handlers[EVENTS] = never
    fireEvent.click(button("Gol contra"))
    const names = within(await screen.findByRole("group", { name: "Quem fez contra?" }))
    settle()
    const [first, second] = ["Ana", "Marcão"].map((name) => names.getByRole("button", { name }))
    fireEvent.click(first!)
    fireEvent.click(first!)
    fireEvent.click(second!)

    expect(screen.getByLabelText("Time Amarelo 0, Time Vermelho 1")).toBeDefined()
  })

  test("one tap is one result of the penalty", async () => {
    keepLeaving()
    const api = await open()
    api.handlers[EVENTS] = never
    fireEvent.click(button("Pênalti"))
    await choose("Quem bate?", "Caio")
    const saved = await screen.findByRole("button", { name: "Defendido" })
    pass(1)
    const scored = screen.getByRole("button", { name: "Gol" })
    fireEvent.click(saved)
    fireEvent.click(saved)
    fireEvent.click(scored)
    fireEvent.click(screen.getByRole("tab", { name: "Linha do tempo", hidden: true }))

    expect(await screen.findAllByText(/^Pênalti de Caio defendido por/)).toHaveLength(1)
    expect(screen.queryByText(/Gol de pênalti/)).toBeNull()
  })

  test.each([
    ["Gol contra", "Quem fez contra?"],
    ["Pênalti", "Quem bate?"],
  ])("the second tap on \"%s\" does not choose who is under it", async (action, question) => {
    const api = await open()
    fireEvent.click(button(action))
    const names = within(await screen.findByRole("group", { name: question }))
    pass(0.4)
    fireEvent.click(names.getByRole("button", { name: "Ana" }))
    await act(() => Promise.resolve())

    expect(screen.getByRole("group", { name: question })).toBeDefined()
    expect(api.writes()).toEqual([])
  })

  test("the second tap on who scored against does not score for who was under the sheet", async () => {
    const api = await open()
    api.handlers[EVENTS] = never
    fireEvent.click(button("Gol contra"))
    await choose("Quem fez contra?", "Ana")
    const row = screen.getByRole("button", { name: "Marcar gol de Caio", hidden: true })
    expect(row.getAttribute("aria-disabled")).toBe("true")
    fireEvent.click(row)
    expect(screen.getByLabelText("Time Amarelo 0, Time Vermelho 1")).toBeDefined()

    await waitFor(() => expect(row.getAttribute("aria-disabled")).toBeNull())
    fireEvent.click(row)
    expect(screen.getByLabelText("Time Amarelo 0, Time Vermelho 2")).toBeDefined()
  })

  test.each([
    ["the X", () => fireEvent.click(screen.getByRole("button", { name: /Fechar/ }))],
    ["Escape", () => fireEvent.keyDown(document.activeElement!, { key: "Escape" })],
  ])("%s closes the sheet at any time", async (_, closeSheet) => {
    await open()
    fireEvent.click(button("Pênalti"))
    await choose("Quem bate?", "Ana")
    await screen.findByRole("dialog", { name: "Deu o quê?" })
    closeSheet()

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  test("the second tap on who takes the penalty does not choose its result", async () => {
    const api = await open()
    api.handlers[EVENTS] = never
    fireEvent.click(button("Pênalti"))
    await choose("Quem bate?", "Caio")
    const row = await screen.findByRole("button", { name: "Gol" })
    fireEvent.click(row)
    pass(0.3)
    fireEvent.click(row)
    expect(screen.getByRole("dialog", { name: "Deu o quê?" })).toBeDefined()
    expect(screen.queryByText(/registrado/)).toBeNull()

    pass(0.3)
    fireEvent.click(row)
    expect(await screen.findByText("Gol de pênalti de Caio registrado")).toBeDefined()
  })

  test("the second tap on the player does not close the sheet from the outside", async () => {
    await open()
    const tapOutside = () => {
      const outside = document.querySelector("[data-slot=sheet-overlay]")!
      fireEvent.pointerDown(outside)
      fireEvent.mouseDown(outside)
      fireEvent.click(outside)
    }
    fireEvent.click(button("Pênalti"))
    await choose("Quem bate?", "Caio")
    pass(0.4)
    tapOutside()
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(screen.getByRole("dialog", { name: "Deu o quê?" })).toBeDefined()

    pass(0.2)
    tapOutside()
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    fireEvent.click(button("Pênalti"))
    expect(await screen.findByRole("group", { name: "Quem bate?" })).toBeDefined()
  })

  test.each(["Gol contra", "Pênalti"])("\"%s\" opens at the question, with nothing that brings the keyboard up", async (action) => {
    await open()
    fireEvent.click(button(action))
    const title = await screen.findByRole("heading", { name: /^Quem/ })

    await waitFor(() => expect(document.activeElement).toBe(title))
    expect(screen.queryByRole("searchbox")).toBeNull()
  })

  test("a save counts for nobody when the other team has no goalkeeper", async () => {
    await open()
    fireEvent.click(button("Pênalti"))
    await choose("Quem bate?", "Ana")

    expect(await screen.findByText("Sem goleiro registrado: a defesa não conta para ninguém.")).toBeDefined()
  })

  test("closed halfway, records nothing", async () => {
    const api = await open()
    fireEvent.click(button("Pênalti"))
    await choose("Quem bate?", "Ana")
    fireEvent.click(await screen.findByRole("button", { name: /Fechar/ }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

    expect(api.writes()).toEqual([])
  })
})

describe("a command that does not work", () => {
  const lost = () => Promise.reject(new TypeError("Failed to fetch"))
  const alerts = () => screen.queryAllByRole("alert").map((one) => one.textContent)
  const tapGoal = (name: string) => fireEvent.click(button(`Marcar gol de ${name}`))
  const eventIds = (api: Api) => api.writes().map(({ body }) => (body as RecordEventRequest).clientEventId)

  test("says which one, and the next failure does not take it away", async () => {
    const api = await open()
    api.handlers[EVENTS] = lost
    tapGoal("Ana")
    await waitFor(() => expect(alerts()).toHaveLength(1))
    await settled(api)
    tapGoal("Caio")
    await waitFor(() => expect(alerts()).toHaveLength(2))

    expect(alerts().sort()).toEqual([
      "Gol de Ana pode não ter sido registrado. Ficamos sem resposta: confira o placar.",
      "Gol de Caio pode não ter sido registrado. Ficamos sem resposta: confira o placar.",
    ])
    expect(screen.queryByRole("button", { name: /Fechar/ })).toBeNull()

    pass(2)
    await waitFor(() => expect(isDisabled(button("Marcar gol de Ana"))).toBe(false), { timeout: 3000 })
    api.handlers[EVENTS] = () => new Promise(() => {})
    tapGoal("Ana")
    await waitFor(() => expect(alerts()).toEqual([expect.stringMatching(/^Gol de Caio/)]))
  })

  test("a refusal that only the API knows reads the access again", async () => {
    const api = await open()
    const before = api.queryClient.getQueryState(["access"])?.dataUpdateCount ?? 0
    api.handlers[EVENTS] = () => refusal(403, "not_a_member", "Você saiu do grupo.")
    tapGoal("Ana")

    await waitFor(() => expect(alerts()).toEqual(["Gol de Ana não foi registrado. Você saiu do grupo."]))
    await waitFor(() => {
      const access = api.queryClient.getQueryState(["access"])
      expect(access?.isInvalidated || (access?.dataUpdateCount ?? 0) > before || access?.fetchStatus === "fetching").toBe(true)
    })
  })

  describe("with the screen already closed", () => {
    function Leavable() {
      const [isOpen, setIsOpen] = useState(true)
      return (
        <>
          <button type="button" onClick={() => setIsOpen(!isOpen)}>
            Ir e vir
          </button>
          {isOpen ? <Page /> : null}
        </>
      )
    }
    async function leaveWithGoal() {
      const { response, answer } = later()
      const api = stubApi({ [GET]: () => Response.json(match), [GET_SESSION]: () => Response.json(session), [EVENTS]: () => response })
      const queryClient = renderInGroup(<Leavable />, "admin")
      await screen.findByRole("button", { name: "Marcar gol de Ana" })
      settle()
      tapGoal("Ana")
      await waitFor(() => expect(api.writes()).toHaveLength(1))
      fireEvent.click(button("Ir e vir"))
      return { ...api, queryClient, answer }
    }

    test("still says so, and the retry on coming back has the same identity", async () => {
      const api = await leaveWithGoal()
      api.answer(new Response(null, { status: 502 }))
      expect(await screen.findByText(/^Gol de Ana pode não ter sido registrado\./)).toBeDefined()

      pass(2)
      fireEvent.click(button("Ir e vir"))
      await screen.findByRole("button", { name: "Marcar gol de Ana" })
      settle()
      tapGoal("Ana")
      await waitFor(() => expect(api.writes()).toHaveLength(2))
      const [first, second] = eventIds(api)
      expect(second).toBe(first)
    })

    test("a goal on its way is still on the score on coming back", async () => {
      await leaveWithGoal()
      fireEvent.click(button("Ir e vir"))

      expect(await screen.findByLabelText("Time Amarelo 1, Time Vermelho 0")).toBeDefined()
    })

    test("the end that fails after the match was opened again is told there, without its question", async () => {
      const { response, answer } = later()
      stubApi({ [GET]: () => Response.json(match), [GET_SESSION]: () => Response.json(session), [FINISH]: () => response })
      renderInGroup(<Leavable />, "admin")
      await screen.findByRole("button", { name: "Encerrar partida" })
      fireEvent.click((await askToFinish()).getByRole("button", { name: "Encerrar partida" }))
      const leave = () => fireEvent.click(screen.getByText("Ir e vir"))
      leave()
      leave()
      await screen.findByRole("button", { name: "Encerrar partida" })
      answer(refusal(403, "only_admin_before_time", "Só o admin pode encerrar antes."))

      expect(await screen.findByText("A partida 4 não foi encerrada. Só o admin pode encerrar antes.")).toBeDefined()
    })

    test("tells nothing to who signed in after", async () => {
      const api = await leaveWithGoal()
      await signInAsMarta(api.queryClient)
      api.answer(new Response(null, { status: 502 }))
      await settled(api)

      expect(screen.queryByText(/registrado\./)).toBeNull()
    })
  })
})

describe("a goal after the phone slept with the page open", () => {
  test("has the second of the tap by the clock of the server", async () => {
    const api = await open()
    api.handlers[EVENTS] = () => new Promise(() => {})
    vi.setSystemTime(Date.now() + 240_000)
    api.handlers[GET] = () => Response.json(matchOf({ serverNow: at("07:00") }))
    fireEvent.click(button("Marcar gol de Ana"))
    await waitFor(() => expect(api.writes()).toHaveLength(1))

    expect(api.writes()[0]?.body).toMatchObject({ playedS: 420 })
  })

  test("without sleeping, reads nothing before it", async () => {
    const api = await open()
    api.handlers[EVENTS] = () => new Promise(() => {})
    const before = matchReads(api).length
    pass(30)
    fireEvent.click(button("Marcar gol de Ana"))
    await waitFor(() => expect(api.writes()).toHaveLength(1))

    expect(matchReads(api)).toHaveLength(before)
  })
})

describe("until the rules of the session are known", () => {
  test("does not let anybody score, and offers a new try", async () => {
    const { response, answer } = later()
    const api = stubApi({ [GET]: () => Response.json(match), [GET_SESSION]: () => response })
    renderInGroup(<Page />, "admin")
    expect(await screen.findByRole("status", { name: "Carregando os times" })).toBeDefined()
    expect(screen.queryByRole("button", { name: /Marcar gol/ })).toBeNull()
    expect(button("Pausar o cronômetro")).toBeDefined()
    answer(refusal(403, "forbidden", "Você não pode fazer isso."))
    const retry = await screen.findByRole("button", { name: "Tentar de novo" })
    api.handlers[GET_SESSION] = () => Response.json(withAssists)
    fireEvent.click(retry)
    const row = await screen.findByRole("button", { name: "Marcar gol de Ana" })
    settle()
    fireEvent.click(row)

    expect(screen.getByRole("region", { name: "Assistência de?" })).toBeDefined()
  })
})

describe("CA9: who can end it, and when", () => {
  test("the moderator only after the time, and is told why", async () => {
    await open({ serverNow: at("09:58") }, "moderator")
    const finish = button("Encerrar partida")
    expect(isDisabled(finish)).toBe(true)
    expect(document.getElementById(finish.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Só o admin pode encerrar antes"
    )
    fireEvent.click(finish)
    expect(screen.queryByRole("alertdialog")).toBeNull()
    pass(3)

    await waitFor(() => expect(isDisabled(button("Encerrar partida"))).toBe(false))
    expect(screen.queryByText("Só o admin pode encerrar antes")).toBeNull()
    expect((await askToFinish()).queryByText(/Ainda faltam/)).toBeNull()
  })

  test.each(["owner", "admin"] as const)("the %s before the time, knowing how much is missing", async (role) => {
    const api = await open({ serverNow: at("06:48") }, role)
    const question = await askToFinish()

    expect(question.getByText("Amarelo 0 × 0 Vermelho. O placar fica assim. Ainda faltam 3:12.")).toBeDefined()
    fireEvent.click(question.getByRole("button", { name: "Continuar jogando" }))
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(api.writes()).toEqual([])
  })

  test("CA10: the player only watches", async () => {
    await open({ ...overtime, score: { a: 2, b: 1 } }, "player")

    expect(screen.getByLabelText("Time Amarelo 2, Time Vermelho 1")).toBeDefined()
    expect(screen.getAllByRole("button").map((one) => one.getAttribute("aria-label"))).toEqual(["Voltar"])
  })

  test("ending leads to the next match, and a second tap sends nothing", async () => {
    const api = await open(overtime)
    const { response, answer } = later()
    api.handlers[FINISH] = () => response
    const question = await askToFinish()
    fireEvent.click(question.getByRole("button", { name: "Encerrar partida" }))
    fireEvent.click(question.getByRole("button", { name: "Encerrar partida" }))
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    const finished = matchOf({ ...overtime, status: "finished", endedAt: at("12:00") })
    api.handlers[GET] = () => Response.json(finished)
    answer(Response.json(finished))

    await waitFor(() => expect(navigation.replace.mock.calls).toEqual([[`${GAME_PATH}/next`]]))
    expect(screen.getByText("Encerrada")).toBeDefined()
    expect(api.writes()).toEqual([{ route: FINISH, body: undefined }])
  })

  test("a refusal stays in the question, and the match goes on", async () => {
    const api = await open(overtime, "moderator")
    api.handlers[FINISH] = () => refusal(403, "only_admin_before_time", "Só o admin pode encerrar antes.")
    const question = await askToFinish()
    fireEvent.click(question.getByRole("button", { name: "Encerrar partida" }))

    expect((await question.findByRole("alert")).textContent).toBe("Só o admin pode encerrar antes.")
    expect(navigation.replace).not.toHaveBeenCalled()
  })
})

const tabNames = () => screen.getAllByRole("tab").map((tab) => tab.textContent)
const openTab = async (name: string) => {
  fireEvent.click(screen.getByRole("tab", { name }))
  return within(await screen.findByRole("tabpanel", { name }))
}

describe("the tabs", () => {
  test("who operates records first, and the address keeps the tab", async () => {
    await open()
    expect(tabNames()).toEqual(["Marcar", "Linha do tempo", "Tabela"])
    await openTab("Tabela")
    expect(window.location.search).toBe("?tab=table")
    expect(screen.queryByRole("button", { name: "Encerrar partida" })).toBeNull()

    await openTab("Marcar")
    expect(window.location.search).toBe("")
    expect(button("Encerrar partida")).toBeDefined()
  })

  test("CA10: the player has only what happened and the table, whatever the address says", async () => {
    window.history.replaceState(null, "", "?tab=score")
    await open({ events: [goalOf(ana)], score: { a: 1, b: 0 } }, "player", withAssists)

    expect(tabNames()).toEqual(["Linha do tempo", "Tabela"])
    expect(screen.getByText("Gol de Ana")).toBeDefined()
    expect(screen.queryByRole("button", { name: /Marcar gol|Completar|Gol contra|Pênalti|cronômetro|Encerrar/ })).toBeNull()
  })
})

describe("CA9: the timeline", () => {
  test("has every event in order, with its minute, from the newest", async () => {
    window.history.replaceState(null, "", "?tab=timeline")
    await open({
      events: [
        goalOf(ana, { minuteS: 10, relatedPlayerId: keeper.id }),
        { ...eventOf(ana), type: "own_goal", relatedPlayerId: null, minuteS: 70 },
        goalOf(caio, { minuteS: 130, isPenalty: true }),
        { ...eventOf(caio), type: "missed_penalty", result: "saved", relatedPlayerId: keeper.id, minuteS: 190 },
        { ...eventOf(ana), type: "missed_penalty", result: "saved", relatedPlayerId: null, minuteS: 250 },
        { ...eventOf(ana), type: "missed_penalty", result: "off_target", relatedPlayerId: null, minuteS: 310 },
      ],
      score: { a: 1, b: 2 },
    })

    const rows = within(screen.getByRole("tabpanel")).getAllByRole("listitem")
    expect(rows.map((row) => row.textContent)).toEqual([
      "6'Pênalti de Ana pra foraTime Amarelo",
      "5'Pênalti de Ana defendidoTime Amarelo",
      "4'Pênalti de Caio defendido por MarcãoTime Vermelho",
      "3'Gol de pênalti de CaiopenTime Vermelho",
      "2'Gol contra de AnaTime Amarelo",
      "1'Gol de Ana · assist. MarcãoTime Amarelo",
    ])
  })

  test("says when nothing happened yet", async () => {
    await open({}, "player")

    expect(screen.getByText("Nenhum lance ainda.")).toBeDefined()
  })

  const mine = goalOf(ana)
  const ofOthers = goalOf(ana, { recordedByMe: false })
  const lonely = goalOf(caio)
  const penalty = goalOf(ana, { isPenalty: true })
  const complete = goalOf(ana, { relatedPlayerId: keeper.id })

  test.each([
    ["admin", withAssists, 2],
    ["moderator", withAssists, 1],
    ["player", withAssists, 0],
    ["admin", session, 0],
  ] as const)("RN-065: lets the %s complete the assist of the goals that they can", async (role, game, count) => {
    window.history.replaceState(null, "", "?tab=timeline")
    await open({ events: [mine, ofOthers, lonely, penalty, complete] }, role, game)

    expect(screen.queryAllByRole("button", { name: /Completar assistência/ })).toHaveLength(count)
  })

  test("completes it with one of the teammates", async () => {
    window.history.replaceState(null, "", "?tab=timeline")
    const api = await open({ events: [mine], score: { a: 1, b: 0 } }, "moderator", withAssists)
    api.handlers[`PUT ${PATH}/events/${mine.id}/assist`] = () => new Promise(() => {})
    fireEvent.click(button("Completar assistência: Gol de Ana"))
    const sheet = within(await screen.findByRole("dialog", { name: "Assistência de?" }))
    expect(sheet.queryByRole("button", { name: "Ana" })).toBeNull()
    settle()
    fireEvent.click(sheet.getByRole("button", { name: "Marcão" }))

    expect(await screen.findByText("Gol de Ana · assist. Marcão")).toBeDefined()
    await waitFor(() => expect(api.writes().map(({ body }) => body)).toEqual([{ assistPlayerId: keeper.id }]))
  })
})

describe("CA9 and CALC-04: the table", () => {
  test("ranks by the matches that are over, and shows this one as it is now", async () => {
    window.history.replaceState(null, "", "?tab=table")
    await open({ score: { a: 0, b: 3 } }, "player")

    const [, ...rows] = within(await screen.findByRole("table", { name: "Classificação" })).getAllByRole("row")
    expect(rows.map((row) => [...row.querySelectorAll("td")].slice(1).map((cell) => cell.textContent))).toEqual([
      ["Vermelho", "4", "2", "1", "1", "0", "+1"],
      ["Preto", "3", "2", "1", "0", "1", "0"],
      ["Amarelo", "1", "2", "0", "1", "1", "−1"],
    ])
    const matches = within(screen.getByRole("heading", { name: "Partidas" }).closest("section")!).getAllByRole("listitem")
    expect(matches.map((row) => row.textContent)).toEqual([
      "1Amarelo1 × 1VermelhoEmpate · Amarelo ficou",
      "2Amarelo0 × 1Preto",
      "3Preto1 × 2Vermelho",
      expect.stringMatching(/^4Amarelo0 × 3.*Vermelho$/),
      "5A definir—A definir",
      "6A definir—A definir",
    ])
  })

  test("says that it is loading, and offers a new try", async () => {
    window.history.replaceState(null, "", "?tab=table")
    const { response, answer } = later()
    const api = stubApi({ [GET]: () => Response.json(match), [GET_SESSION]: () => response })
    renderInGroup(<Page />, "player")
    expect(await screen.findByRole("status", { name: "Carregando a tabela" })).toBeDefined()
    answer(refusal(403, "forbidden", "Você não pode fazer isso."))
    const retry = await screen.findByRole("button", { name: "Tentar de novo" })
    api.handlers[GET_SESSION] = () => Response.json(session)
    fireEvent.click(retry)

    expect(await screen.findByRole("table", { name: "Classificação" })).toBeDefined()
  })
})

describe("a match that is not played any more", () => {
  test("a finished one says so and leads to the game", async () => {
    render(() => Response.json(matchOf({ status: "finished", endedAt: at("02:00") })))

    expect(await screen.findByText("Encerrada")).toBeDefined()
    expect(screen.getByRole("link", { name: "Abrir o jogo" }).getAttribute("href")).toBe(GAME_PATH)
    expect(screen.queryByText("Ao vivo")).toBeNull()
    expect(screen.queryByRole("timer")).toBeNull()
    expect(screen.queryByRole("button", { name: "Encerrar partida" })).toBeNull()
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test("one that waits for the tiebreak has the clock stopped and nothing to record", async () => {
    await open({ status: "awaiting_tiebreak", endedAt: at("02:00") }, "player")
    pass(60)
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)))

    expect(time()).toBe("08:00")
    expect(screen.queryByText("Ao vivo")).toBeNull()
    expect(screen.getByText("Partida 1 empatada. Falta escolher quem fica.")).toBeDefined()
    expect(screen.getAllByRole("button").map((one) => one.getAttribute("aria-label"))).toEqual(["Voltar"])
  })
})

describe("the other states", () => {
  test("says that it is loading", async () => {
    render(() => new Promise(() => {}))

    expect(await screen.findByRole("status", { name: "Carregando o jogo" })).toBeDefined()
  })

  test("a match that is not of this group is not found", async () => {
    render(() => refusal(404, "not_found", "Não encontramos."))

    expect(await screen.findByText("Não encontramos esse jogo.")).toBeDefined()
  })

  test("offers a new try when it cannot be read", async () => {
    const api = render(() => refusal(403, "forbidden", "Você não pode fazer isso."))
    const retry = await screen.findByRole("button", { name: "Tentar de novo" })
    api.handlers[GET] = () => Response.json(match)
    fireEvent.click(retry)

    expect(await screen.findByRole("timer")).toBeDefined()
  })
})

describe("the channel of the match", () => {
  const scoreIs = (a: number, b: number) =>
    waitFor(() => expect(screen.getByLabelText(`Time Amarelo ${String(a)}, Time Vermelho ${String(b)}`)).toBeDefined())
  const withGoals = (events: MatchEvent[], serverNow: string, fields: Partial<Match> = {}) => {
    const goals = (teamId: string) => events.filter((event) => event.teamId === teamId).length
    return matchOf({ events, score: { a: goals(match.teams.a.id), b: goals(match.teams.b.id) }, serverNow: at(serverNow), ...fields })
  }

  async function openLive(role?: GroupRole, game = session) {
    const api = await open({}, role, game)
    await waitFor(() => expect(FakeEventSource.open).toHaveLength(1))
    return api
  }

  /** What the API has from now on, and tells about. */
  function publish(api: Api, latest: Match) {
    api.handlers[GET] = () => Response.json(latest)
    act(() => FakeEventSource.last.update({ changes: ["match"], matchId: match.id }))
  }

  /** Tells about the match, and waits until it was read again. */
  async function reread(api: Api, latest: Match) {
    const { length } = matchReads(api)
    publish(api, latest)
    await waitFor(() => expect(matchReads(api).length).toBeGreaterThan(length))
    await settled(api)
  }

  test("is only one, for the match and its session", async () => {
    const api = await openLive()
    await reread(api, match)
    expect(FakeEventSource.opened).toHaveLength(1)
    expect(FakeEventSource.last.url).toContain(`${SESSIONS_PATH}/${session.id}/events`)
  })

  test("shows the goal, the pause, the resume and the end of another device", async () => {
    const api = await openLive("player")
    const goal = goalOf(caio, { recordedByMe: false })
    publish(api, withGoals([goal], "03:10"))
    await scoreIs(0, 1)

    const pause = { clientEventId: PAUSE_ID, pausedAt: at("03:20"), resumedAt: null }
    publish(api, withGoals([goal], "03:30", { pauses: [pause] }))
    expect(await screen.findByText("Pausado")).toBeDefined()
    expect(time()).toBe("06:40")

    publish(api, withGoals([goal], "04:00", { pauses: [{ ...pause, resumedAt: at("03:50") }] }))
    await waitFor(() => expect(screen.queryByText("Pausado")).toBeNull())
    expect(time()).toBe("06:30")

    publish(api, withGoals([goal], "05:00", { status: "finished", endedAt: at("05:00") }))
    expect(await screen.findByText("Encerrada")).toBeDefined()
  })

  test("has the time of the server at each read, whatever the device says", async () => {
    const api = await openLive()
    pass(40)
    await reread(api, matchOf({ serverNow: at("03:42") }))
    expect(time()).toBe("06:18")
  })

  test("a goal of this device counts once when its update comes before its answer", async () => {
    const api = await openLive()
    const { response, answer } = later()
    api.handlers[EVENTS] = () => response
    fireEvent.click(button("Marcar gol de Caio"))
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    const { clientEventId: id } = api.writes()[0]?.body as RecordEventRequest
    const written = withGoals([goalOf(caio, { id })], "03:01")
    publish(api, written)
    await waitFor(() => expect(matchReads(api)).toHaveLength(2))
    await scoreIs(0, 1)

    answer(Response.json(written))
    await settled(api)
    await scoreIs(0, 1)
  })

  test("a goal on its way stays on the score with the one of another device", async () => {
    const api = await openLive()
    api.handlers[EVENTS] = () => new Promise(() => {})
    fireEvent.click(button("Marcar gol de Caio"))
    publish(api, withGoals([goalOf(ana, { recordedByMe: false })], "03:05"))

    await scoreIs(1, 1)
  })

  test("a goal on its way moves to the minute of the pause that this device did not know of", async () => {
    const api = await openLive()
    api.handlers[EVENTS] = () => new Promise(() => {})
    fireEvent.click(button("Marcar gol de Caio"))
    expect(await screen.findByText("Caio 4'")).toBeDefined()

    await reread(api, paused({ serverNow: at("03:05") }))
    expect(await screen.findByText("Caio 3'")).toBeDefined()

    await reread(api, matchOf({ pauses: resumed.pauses, serverNow: at("03:10") }))
    expect(await screen.findByText("Caio 3'")).toBeDefined()
  })

  test("a read from before what is on the screen does not take the score back", async () => {
    const api = await openLive()
    await reread(api, withGoals([goalOf(caio)], "03:10"))
    await reread(api, matchOf({ serverNow: at("03:05") }))
    await scoreIs(0, 1)
  })

  test("a goal of another device that was being read is not lost to the answer of a command", async () => {
    const api = await openLive()
    const [command, read] = [later(), later()]
    api.handlers[EVENTS] = () => command.response
    fireEvent.click(button("Marcar gol de Caio"))
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    const { clientEventId: id } = api.writes()[0]?.body as RecordEventRequest
    const mine = goalOf(caio, { id })
    const both = withGoals([mine, goalOf(ana, { recordedByMe: false })], "03:05")
    api.handlers[GET] = () => read.response
    act(() => FakeEventSource.last.update({ changes: ["match"], matchId: match.id }))
    await waitFor(() => expect(matchReads(api)).toHaveLength(2))

    api.handlers[GET] = () => Response.json(both)
    command.answer(Response.json(withGoals([mine], "03:01")))
    await scoreIs(1, 1)
  })

  test("the question of the assist and the open sheet stay through a read", async () => {
    const api = await openLive("admin", withAssists)
    api.handlers[EVENTS] = () => new Promise(() => {})
    fireEvent.click(button("Marcar gol de Ana"))
    expect(screen.getByRole("region", { name: "Assistência de?" })).toBeDefined()
    await reread(api, withGoals([goalOf(caio, { recordedByMe: false })], "03:05"))
    expect(screen.getByRole("region", { name: "Assistência de?" })).toBeDefined()

    fireEvent.click(button("Pênalti"))
    const caioRow = await within(await screen.findByRole("group", { name: "Quem bate?" })).findByRole("button", { name: "Caio" })
    settle()
    fireEvent.click(caioRow)
    const result = await screen.findByRole("button", { name: "Defendido" })
    await reread(api, withGoals([goalOf(caio, { recordedByMe: false })], "03:09"))
    expect(result.isConnected).toBe(true)
  })

  test("closes with the screen", async () => {
    await openLive()
    cleanup()
    expect(FakeEventSource.open).toHaveLength(0)
  })
})
