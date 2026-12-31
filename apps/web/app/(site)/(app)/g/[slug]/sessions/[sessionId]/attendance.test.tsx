import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { AttendancePlayer, AttendanceResponse, GroupRole, Session } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION } from "../../../../../../../features/group-shell/testing"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import {
  attendanceOf,
  attendancePlayerOf,
  later,
  sessionOf,
  signInAsMarta,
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
const PATH = `${SESSIONS_PATH}/${session.id}`
const GET = `GET ${PATH}/attendance`
const ANSWER = `PUT ${PATH}/attendance/me`
const markOf = ({ id }: AttendancePlayer) => `PUT ${PATH}/attendance/${id}`

const rodrigo = attendancePlayerOf({ name: "Rodrigo Ferraz", isMe: true, elo: 1287 })
const dudu = attendancePlayerOf({ name: "Eduardo Lima", nickname: "Dudu", status: "confirmed", elo: 1176 })
const guga = attendancePlayerOf({ name: "Guga", type: "guest" })
const marcao = attendancePlayerOf({ name: "Marcão", position: "goalkeeper" })

const DEADLINE = "2026-11-10T22:45:00.000Z"

beforeEach(() => {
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

type Opening = { role?: GroupRole; game?: Partial<Session> }

async function open(attendance: AttendanceResponse, { role = "player", game }: Opening = {}) {
  const api = stubApi({
    [`GET ${PATH}`]: () => Response.json({ ...session, ...game }),
    [GET]: () => Response.json(attendance),
  })
  const queryClient = renderInGroup(<Page />, role)
  await screen.findByText(/de linha confirmado/)
  return { ...api, queryClient }
}

/** The attendance as the player Rodrigo reads it. */
function asRodrigo(
  mine: Partial<AttendancePlayer> = {},
  answers: NonNullable<AttendanceResponse["me"]>["answers"] = ["going", "not_going", "injured"],
  fields: Partial<AttendanceResponse> = {}
) {
  return attendanceOf({
    players: [dudu, guga, marcao, { ...rodrigo, ...mine }],
    me: { playerId: rodrigo.id, answers, answerDeadline: DEADLINE },
    ...fields,
  })
}

const button = (name: string) => screen.getByRole("button", { name })
const queryButton = (name: string) => screen.queryByRole("button", { name })
const tap = (name: string) => fireEvent.click(button(name))
const heroOf = () => within(document.querySelector<HTMLElement>('[data-slot="hero"]')!)
const rows = () => [...document.querySelectorAll('[data-slot="list-row"]')].map((row) => row.textContent)
const rowOf = (name: string) => screen.getByText(name).closest<HTMLElement>('[data-slot="list-row"]')!
const chipOf = (name: string) => rowOf(name).querySelector('[data-slot="status-chip"]')?.textContent

const result = () => within(screen.getByRole("region", { name: "Lista de presença" })).getByRole("status")

describe("the hero", () => {
  test("shows the counter as the API gives it", async () => {
    await open(attendanceOf())

    const text = document.querySelector('[data-slot="hero"]')?.textContent
    expect(text).toContain("12de linha confirmados")
    expect(text).toContain("2 times fechados · faltam 3 para o próximo time")
    expect(text).toContain("Goleiros 1/3")
  })

  test.each([
    [{ outfieldConfirmed: 1, teamCount: 0, missingForNextTeam: 4 }, "1de linha confirmadoFaltam 4 para o primeiro time"],
    [{ outfieldConfirmed: 9, teamCount: 1, missingForNextTeam: 1 }, "1 time fechado · falta 1 para o próximo time"],
    [{ outfieldConfirmed: 15, teamCount: 3, missingForNextTeam: null }, "15de linha confirmados3 times fechados"],
  ])("with %o says %s", async (counter, expected) => {
    const base = attendanceOf().counter
    await open(attendanceOf({ counter: { ...base, goalkeeperLimit: null, ...counter } }))

    const text = document.querySelector('[data-slot="hero"]')?.textContent
    expect(text).toContain(expected)
    expect(text).not.toContain("Goleiros")
  })

  test("counts the queue and everybody who confirmed, out of the list", async () => {
    const goalkeeper = { ...marcao, status: "confirmed" as const }
    const queued = attendancePlayerOf({ name: "Igor", status: "queued", queuePosition: 1 })
    await open(attendanceOf({ players: [dudu, guga, goalkeeper, queued] }))

    const text = document.querySelector('[data-slot="hero"]')?.textContent
    expect(text).toContain("para o próximo time · 1 na fila")
    expect(text).toContain("Total 2 de 4")
  })

  test("does not speak of a queue that has nobody", async () => {
    await open(attendanceOf({ players: [dudu] }))

    expect(document.querySelector('[data-slot="hero"]')?.textContent).not.toContain("na fila")
  })

  test("is the only one, and the day, the court and the way there stay on the screen", async () => {
    await open(attendanceOf())

    expect(document.querySelectorAll('[data-slot="hero"]')).toHaveLength(1)
    expect(screen.getByText("Terça, 10/11")).toBeDefined()
    expect(screen.getByText("20h")).toBeDefined()
    expect(screen.getByText("Arena Vila Madalena")).toBeDefined()
    expect(screen.getByRole("link", { name: "Como chegar" })).toBeDefined()
  })
})

describe("the player answers", () => {
  test("going, which shows at once and before the API answers", async () => {
    const api = await open(asRodrigo())
    const { response, answer } = later()
    api.handlers[ANSWER] = () => response
    expect(screen.getByText("Você vai?")).toBeDefined()
    tap("Vou jogar")

    expect(await screen.findByText("Você vai jogar")).toBeDefined()
    expect(chipOf("Rodrigo Ferraz")).toBe("Confirmado")
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Sua presença" }))
    await waitFor(() => expect(api.writes()).toEqual([{ route: ANSWER, body: { answer: "going" } }]))

    const saved = asRodrigo({ status: "confirmed" }, ["not_going", "injured"], { serverNow: "2026-11-10T15:00:01.000Z" })
    answer(Response.json({ ...saved, counter: { ...saved.counter, outfieldConfirmed: 13 } }))
    expect(await heroOf().findByText("13")).toBeDefined()
    expect(screen.getByText("Você vai jogar")).toBeDefined()
  })

  test("and changes the answer", async () => {
    const api = await open(asRodrigo({ status: "confirmed" }, ["not_going", "injured"]))
    api.handlers[ANSWER] = () => Response.json(asRodrigo({ status: "declined" }, ["going"]))
    expect(queryButton("Não vou")).toBeNull()
    tap("Mudar")
    tap("Não vou")

    expect(await screen.findByText("Você não vai")).toBeDefined()
    await waitFor(() => expect(api.writes()).toEqual([{ route: ANSWER, body: { answer: "not_going" } }]))
  })

  test("choosing the same answer again sends nothing", async () => {
    const api = await open(asRodrigo({ status: "confirmed" }, ["not_going", "injured"]))
    tap("Mudar")
    tap("Vou jogar")

    expect(await screen.findByText("Você vai jogar")).toBeDefined()
    expect(api.writes()).toEqual([])
  })

  test("the injury, and that it is over", async () => {
    const api = await open(asRodrigo())
    api.handlers[ANSWER] = ({ body }) => {
      const isInjured = (body as { answer: string }).answer === "injured"
      return Response.json(isInjured ? asRodrigo({ status: "injured" }, ["recovered"]) : asRodrigo({ status: "confirmed" }, ["not_going"]))
    }
    tap("Estou lesionado")
    expect(await screen.findByText("Você está lesionado")).toBeDefined()
    expect(chipOf("Rodrigo Ferraz")).toBe("Lesionado")
    await waitFor(() => expect(button("Já posso jogar").hasAttribute("disabled")).toBe(false))
    tap("Já posso jogar")

    expect(await screen.findByText("Você vai jogar")).toBeDefined()
    await waitFor(() =>
      expect(api.writes().map(({ body }) => body)).toEqual([{ answer: "injured" }, { answer: "recovered" }])
    )
  })

  test("the injury is only offered while the API takes it", async () => {
    await open(asRodrigo({ status: "declined" }, ["going"]))
    tap("Mudar")

    expect(button("Vou jogar")).toBeDefined()
    expect(queryButton("Estou lesionado")).toBeNull()
  })

  test("sees the place in the queue", async () => {
    await open(asRodrigo({ status: "queued", queuePosition: 2 }, ["not_going", "injured"]))

    expect(screen.getByText("Você é o 2º na fila")).toBeDefined()
    expect(chipOf("Rodrigo Ferraz")).toBe("2º na fila")
  })

  test("a second tap before the answer sends nothing more", async () => {
    const api = await open(asRodrigo())
    api.handlers[ANSWER] = () => later().response
    const going = button("Vou jogar")
    fireEvent.click(going)
    fireEvent.click(going)

    await waitFor(() => expect(api.writes()).toHaveLength(1))
    expect(button("Mudar").hasAttribute("disabled")).toBe(true)
    await Promise.resolve()
    expect(api.writes()).toHaveLength(1)
  })

  test("the injury makes the players of the group old, because it is of the player and not only of the game", async () => {
    const { handlers, queryClient } = await open(asRodrigo())
    const playersKey = ["groups", SLUG, "players", "all"]
    queryClient.setQueryData(playersKey, { players: [] })
    handlers[ANSWER] = () => Response.json(asRodrigo({ status: "injured" }, ["recovered"]))
    tap("Estou lesionado")

    await waitFor(() => expect(queryClient.getQueryState(playersKey)?.isInvalidated).toBe(true))
  })

  test("an answer that arrives after somebody else signed in is not shown to them", async () => {
    const { handlers, queryClient, writes } = await open(asRodrigo())
    const { response, answer } = later()
    handlers[ANSWER] = () => response
    tap("Vou jogar")
    await waitFor(() => expect(writes()).toHaveLength(1))
    await signInAsMarta(queryClient)
    answer(Response.json(asRodrigo({ status: "confirmed" }, ["not_going"])))

    await waitFor(() => expect(queryClient.isMutating()).toBe(0))
    const kept = queryClient.getQueryData<AttendanceResponse>(["groups", SLUG, "sessions", "attendance", session.id])
    expect(kept?.players.find(({ isMe }) => isMe)?.status).toBeNull()
  })

  test("an answer that arrives after somebody else signed in does not stop what they are reading", async () => {
    const { handlers, queryClient, writes } = await open(asRodrigo())
    const saving = later()
    const reading = later()
    handlers[ANSWER] = () => saving.response
    handlers[GET] = () => reading.response.then((response) => response.clone())
    tap("Vou jogar")
    await waitFor(() => expect(writes()).toHaveLength(1))
    await signInAsMarta(queryClient)
    act(() => {
      void queryClient.resetQueries({ queryKey: ["groups", SLUG, "sessions", "attendance", session.id] })
    })
    expect(await screen.findByRole("status", { name: "Carregando a presença" })).toBeDefined()
    saving.answer(Response.json(asRodrigo({ status: "confirmed" }, ["not_going"])))
    await waitFor(() => expect(queryClient.isMutating()).toBe(0))
    reading.answer(Response.json(attendanceOf({ players: [guga] })))

    expect(await screen.findByText("Guga")).toBeDefined()
  })

  test.each([
    ["a refusal", () => refusal(409, "invalid_transition", "Não dá para fazer isso agora.")],
    ["the end of the session", () => refusal(401, "unauthenticated", "Entre para continuar.")],
    ["no answer", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("%s that arrives after somebody else signed in is not told to them", async (_, answerLate) => {
    const { release } = await answerAndLeave(answerLate)
    release()
    await act(settle)

    expect(screen.queryByText(/Não dá para|sessão acabou|Sem conexão|não mudou/)).toBeNull()
  })

  test("an answer on its way is not shown to who signed in, nor holds theirs", async () => {
    const { api, release } = await answerAndLeave(() => Response.json(asRodrigo({ status: "confirmed" }, ["not_going"])))
    expect(await screen.findByText("Você vai?")).toBeDefined()
    expect(chipOf("Rodrigo Ferraz")).not.toBe("Confirmado")
    api.handlers[ANSWER] = () => later().response
    tap("Não vou")

    await waitFor(() => expect(api.writes().map(({ body }) => body)).toEqual([{ answer: "going" }, { answer: "not_going" }]))
    release()
    await act(settle)
    expect(chipOf("Rodrigo Ferraz")).not.toBe("Confirmado")
  })

  test("sends nothing when somebody else signed in on another tab", async () => {
    const api = await open(asRodrigo())
    await signInOnAnotherTab({ ...api, ...auth })
    tap("Vou jogar")

    await expectChangeNotice("A presença não mudou.")
    expect(api.writes()).toEqual([])
    expect(screen.getByText("Você vai?")).toBeDefined()
  })

  test("a failure on the screen goes away when somebody else signs in", async () => {
    const api = await open(asRodrigo())
    api.handlers[ANSWER] = () => refusal(409, "invalid_transition", "Não dá para fazer isso agora.")
    tap("Vou jogar")
    await screen.findByText("Não dá para fazer isso agora.")
    await signInOnAnotherTab({ ...api, ...auth })
    await comeBackToTab(api.queryClient)

    await waitFor(() => expect(screen.queryByText("Não dá para fazer isso agora.")).toBeNull())
  })

  test("a session that is over says so", async () => {
    await open(asRodrigo())
    auth.getSession.mockResolvedValue({ data: null, error: null })
    tap("Vou jogar")

    expect(await screen.findByText("Sua sessão acabou. Entre de novo.")).toBeDefined()
  })

  test("without a connection says so", async () => {
    const api = await open(asRodrigo())
    auth.getSession.mockRejectedValue(new TypeError("Failed to fetch"))
    tap("Vou jogar")

    expect(await screen.findByText("Sem conexão. Tenta de novo em instantes.")).toBeDefined()
    expect(screen.getByText("Sua presença não mudou.")).toBeDefined()
    expect(api.writes()).toEqual([])
  })
})

/** Rodrigo answers, and Marta signs in before the API does. */
async function answerAndLeave(answerLate: () => Response | Promise<Response>) {
  const api = await open(asRodrigo())
  await signInOnAnotherTab({ ...api, ...auth })
  auth.getSession.mockResolvedValueOnce({ data: SESSION, error: null })
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  api.handlers[ANSWER] = () => released.then(answerLate)
  tap("Vou jogar")
  await waitFor(() => expect(api.writes()).toHaveLength(1))
  await comeBackToTab(api.queryClient)
  return { api, release }
}

describe("until 15 minutes before the game, by the clock of the server", () => {
  const TOO_LATE = "Falta pouco para o jogo. Fale com quem organiza."
  const declinedAt = (serverNow: string, answers: ("going" | "recovered")[] = ["going"]) =>
    asRodrigo({ status: "declined" }, answers, { serverNow })

  test("who is not going can change", async () => {
    await open(declinedAt("2026-11-10T22:40:00.000Z"))

    expect(button("Mudar")).toBeDefined()
    expect(screen.queryByText(TOO_LATE)).toBeNull()
  })

  test("after it, sees who to talk to", async () => {
    await open(declinedAt("2026-11-10T22:45:00.001Z", []))

    expect(await screen.findByText(TOO_LATE)).toBeDefined()
    expect(queryButton("Mudar")).toBeNull()
  })

  test("the text takes the place of the button with the screen open", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { queryClient } = await open(declinedAt("2026-11-10T22:44:50.000Z"))
    vi.setTimerTickMode("manual")
    const readAt = queryClient.getQueryState(["groups", SLUG, "sessions", "attendance", session.id])!.dataUpdatedAt
    await act(() => vi.advanceTimersByTimeAsync(readAt + 10_000 - Date.now()))
    expect(button("Mudar")).toBeDefined()
    expect(screen.queryByText(TOO_LATE)).toBeNull()

    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(screen.getByText(TOO_LATE)).toBeDefined()
    expect(queryButton("Mudar")).toBeNull()
  })

  test("who has not answered, or gives up, is not held by it", async () => {
    await open(asRodrigo({}, ["going", "not_going", "injured"], { serverNow: "2026-11-10T22:50:00.000Z" }))

    expect(button("Não vou")).toBeDefined()
    expect(screen.queryByText(TOO_LATE)).toBeNull()
  })

  test.each([
    ["the first answer", {}, ["going", "not_going", "injured"], "Vou jogar", "going"],
    ["the end of an injury", { status: "injured" }, ["recovered"], "Já posso jogar", "recovered"],
  ] as const)("does not hold %s, which is sent after it", async (_what, mine, answers, label, answer) => {
    const serverNow = "2026-11-10T22:50:00.000Z"
    const api = await open(asRodrigo(mine, [...answers], { serverNow }))
    api.handlers[ANSWER] = () => Response.json(asRodrigo({ status: "confirmed" }, ["not_going"], { serverNow }))
    tap(label)

    expect(await screen.findByText("Você vai jogar")).toBeDefined()
    await waitFor(() => expect(api.writes()).toEqual([{ route: ANSWER, body: { answer } }]))
  })

  test("when the API refuses, the list is read again and the text is there", async () => {
    const api = await open(declinedAt("2026-11-10T22:44:00.000Z"))
    api.handlers[ANSWER] = () => refusal(409, "answer_deadline_passed", TOO_LATE)
    api.handlers[GET] = () => Response.json(declinedAt("2026-11-10T22:45:01.000Z", []))
    tap("Mudar")
    tap("Vou jogar")

    await waitFor(() => expect(heroOf().getByText(TOO_LATE)).toBeDefined())
    expect(chipOf("Rodrigo Ferraz")).toBe("Não vai")
  })
})

describe("the list", () => {
  const queued = attendancePlayerOf({ name: "Igor", status: "queued", queuePosition: 1 })
  const second = attendancePlayerOf({ name: "Ana", status: "queued", queuePosition: 2 })
  const injured = attendancePlayerOf({ name: "Lucão", status: "injured" })
  const out = attendancePlayerOf({ name: "Bruno Sapo", status: "declined" })

  test("has the goalkeepers and the outfield players apart, with the reader first and the queue in order", async () => {
    await open(asRodrigo({}, [], { players: [out, injured, second, queued, guga, marcao, dudu, rodrigo] }))

    expect(screen.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual([
      "Goleiros",
      "Linha",
      "Configuração do jogo",
    ])
    expect(rows()).toEqual([
      "MMarcãoELO 1200Sem resposta",
      "RFRodrigo FerrazVocê · ELO 1287Sem resposta",
      "DDuduELO 1176Confirmado",
      "IIgorELO 12001º na fila",
      "AAnaELO 12002º na fila",
      "GGugaConvidado · ELO 1200Sem resposta",
      "LLucãoELO 1200Lesionado",
      "BSBruno SapoELO 1200Não vai",
    ])
  })

  test("has only outfield players when nobody is fixed in the goal", async () => {
    await open(asRodrigo(), { game: { config: { ...session.config, goalkeeperMode: "none" } } })

    expect(screen.queryByRole("heading", { name: "Goleiros" })).toBeNull()
    expect(rows()).toHaveLength(4)
    expect(rowOf("Marcão").textContent).toBe("MMarcãoELO 1200Sem resposta")
  })

  test("filters by the answer", async () => {
    await open(asRodrigo({}, [], { players: [out, injured, queued, guga, dudu, rodrigo] }))
    const filters = within(screen.getByRole("group", { name: "Filtrar presença" }))

    expect(filters.getAllByRole("button").map(({ textContent }) => textContent)).toEqual([
      "Todos 6",
      "Confirmados 1",
      "Sem resposta 2",
      "Na fila 1",
      "Lesionados 1",
      "Não vão 1",
    ])
    fireEvent.click(filters.getByRole("button", { name: "Não vão 1" }))
    expect(rows()).toEqual(["BSBruno SapoELO 1200Não vai"])
  })

  test("says when nobody is in a filter", async () => {
    await open(attendanceOf({ players: [dudu] }))
    tap("Lesionados 0")

    expect(within(result()).getByText("Ninguém lesionado.")).toBeDefined()
  })

  test("shows the player the first confirmed ones, and the rest when asked", async () => {
    const confirmed = Array.from({ length: 7 }, (_, index) =>
      attendancePlayerOf({ name: `Craque ${String(index)}`, status: "confirmed" })
    )
    await open(asRodrigo({}, [], { players: [...confirmed, out, rodrigo] }))
    expect(rows()).toHaveLength(7)
    tap("Ver mais 3 confirmados")

    expect(rows()).toHaveLength(9)
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Lista de presença" }))
  })

  test("says when the group has nobody", async () => {
    await open(attendanceOf())

    expect(screen.getByText("Ninguém cadastrado ainda.")).toBeDefined()
  })
})

describe("who runs the game", () => {
  const all = attendanceOf({
    players: [dudu, guga, marcao, rodrigo],
    me: { playerId: rodrigo.id, answers: ["going", "not_going", "injured"], answerDeadline: DEADLINE },
  })

  async function openSheet(name: string) {
    const row = within(rowOf(name)).getByRole("button")
    row.focus()
    fireEvent.click(row)
    return within(await screen.findByRole("dialog", { name: `Presença de ${name}` }))
  }

  test.each(["owner", "admin", "moderator"] as const)("the %s finds a player by name or nickname", async (role) => {
    await open(all, { role })
    // A region that is only born with the text is not read out.
    expect(result().textContent).toBe("")
    const search = screen.getByRole("searchbox", { name: "Buscar jogador" })
    fireEvent.change(search, { target: { value: "eduardo" } })
    expect(rows()).toEqual(["DDuduELO 1176Confirmado"])

    fireEvent.change(search, { target: { value: "zico" } })
    expect(within(result()).getByText("Ninguém com esse nome.")).toBeDefined()
  })

  test("answers for themselves on their own row, not in the hero", async () => {
    const api = await open(all, { role: "admin" })
    api.handlers[markOf(rodrigo)] = () => Response.json(asRodrigo({ status: "confirmed" }))
    expect(screen.queryByText("Você vai?")).toBeNull()
    const sheet = await openSheet("Rodrigo Ferraz")
    fireEvent.click(sheet.getByRole("button", { name: "Confirmado" }))

    await waitFor(() => expect(api.writes()).toEqual([{ route: markOf(rodrigo), body: { status: "confirmed" } }]))
    expect(chipOf("Rodrigo Ferraz")).toBe("Confirmado")
  })

  test("marks anybody, with only what the player can become", async () => {
    const api = await open(all, { role: "moderator" })
    api.handlers[markOf(dudu)] = () => later().response
    const sheet = await openSheet("Dudu")
    expect(sheet.getAllByRole("button").map(({ textContent }) => textContent)).toEqual([
      "Na fila",
      "Lesionado",
      "Não vai",
      "Fechar",
    ])
    fireEvent.click(sheet.getByRole("button", { name: "Não vai" }))

    await waitFor(() => expect(chipOf("Dudu")).toBe("Não vai"))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(rowOf("Dudu").contains(document.activeElement)).toBe(true))
  })

  test("the choices follow a change that arrives with the sheet open", async () => {
    const { queryClient } = await open(all, { role: "moderator" })
    const sheet = await openSheet("Dudu")
    act(() => {
      queryClient.setQueryData(["groups", SLUG, "sessions", "attendance", session.id], {
        ...all,
        players: [{ ...dudu, status: "injured" }, guga, marcao, rodrigo],
      })
    })

    await waitFor(() =>
      expect(sheet.getAllByRole("button").map(({ textContent }) => textContent)).toEqual(["Confirmado", "Fechar"])
    )
  })

  test("the focus goes to the list when the player leaves the filter", async () => {
    const api = await open(all, { role: "moderator" })
    api.handlers[markOf(dudu)] = () => later().response
    tap("Confirmados 1")
    const sheet = await openSheet("Dudu")
    fireEvent.click(sheet.getByRole("button", { name: "Não vai" }))

    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("region", { name: "Lista de presença" })))
  })

  test("is told how many goalkeepers fit, and the chip goes back", async () => {
    const api = await open(all, { role: "admin" })
    const { response, answer } = later()
    api.handlers[markOf(marcao)] = () => response
    const sheet = await openSheet("Marcão")
    fireEvent.click(sheet.getByRole("button", { name: "Confirmado" }))
    await waitFor(() => expect(chipOf("Marcão")).toBe("Confirmado"))
    answer(
      Response.json(
        { code: "goalkeeper_limit_reached", message: "Limite.", details: { limit: 2 } },
        { status: 409 }
      )
    )

    expect(await screen.findByText("Máximo de 2 goleiros")).toBeDefined()
    expect(screen.getByText("A presença de Marcão não mudou.")).toBeDefined()
    await waitFor(() => expect(chipOf("Marcão")).toBe("Sem resposta"))
  })

  test.each([
    [409, "session_already_started", "O jogo já começou."],
    [409, "invalid_transition", "Não dá para fazer isso agora."],
    [403, "forbidden", "Você não pode fazer isso."],
    [503, "session_busy", "Muita gente mexendo neste jogo agora. Tenta de novo."],
  ])("a %i %s gives the reason, takes the chip back and reads the list again", async (status, code, message) => {
    const api = await open(all, { role: "admin" })
    api.handlers[markOf(dudu)] = () => refusal(status, code, message)
    const readsBefore = api.reads().filter(({ route }) => route === GET).length
    const sheet = await openSheet("Dudu")
    fireEvent.click(sheet.getByRole("button", { name: "Lesionado" }))

    expect(await screen.findByText(message)).toBeDefined()
    await waitFor(() => expect(chipOf("Dudu")).toBe("Confirmado"))
    await waitFor(() => expect(api.reads().filter(({ route }) => route === GET).length).toBeGreaterThan(readsBefore))
  })

  test("an answer that was overtaken does not undo the newer one of another player", async () => {
    const api = await open(all, { role: "admin" })
    const first = later()
    const second = later()
    api.handlers[markOf(dudu)] = () => first.response
    api.handlers[markOf(guga)] = () => second.response
    const duduOut = { ...dudu, status: "declined" as const }
    const gugaIn = { ...guga, status: "confirmed" as const }
    fireEvent.click((await openSheet("Dudu")).getByRole("button", { name: "Não vai" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    fireEvent.click((await openSheet("Guga")).getByRole("button", { name: "Confirmado" }))
    await waitFor(() => expect(api.writes()).toHaveLength(2))

    second.answer(
      Response.json({ ...all, players: [duduOut, gugaIn, marcao, rodrigo], serverNow: "2026-11-10T15:00:02.000Z" })
    )
    await waitFor(() => expect(chipOf("Guga")).toBe("Confirmado"))
    first.answer(
      Response.json({ ...all, players: [duduOut, guga, marcao, rodrigo], serverNow: "2026-11-10T15:00:01.000Z" })
    )
    // Only the second one is still on the screen once nothing is being saved.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect([chipOf("Dudu"), chipOf("Guga")]).toEqual(["Não vai", "Confirmado"])
  })
})

describe("what each role does not have", () => {
  test("the player neither searches nor marks the others", async () => {
    await open(asRodrigo())

    expect(screen.queryByRole("searchbox")).toBeNull()
    expect(within(rowOf("Dudu")).queryByRole("button")).toBeNull()
  })

  test("a member without a player only reads", async () => {
    await open(attendanceOf({ players: [dudu, guga] }))

    expect(screen.queryByRole("group", { name: "Sua presença" })).toBeNull()
    expect(queryButton("Vou jogar")).toBeNull()
    expect(rows()).toHaveLength(2)
  })
})

describe("reading the attendance", () => {
  function render(answer: () => Response | Promise<Response>) {
    const api = stubApi({ [`GET ${PATH}`]: () => Response.json(session), [GET]: answer })
    renderInGroup(<Page />, "player")
    return api
  }

  test("says that it is loading, with the game already on the screen", async () => {
    render(() => later().response)

    expect(await screen.findByRole("status", { name: "Carregando a presença" })).toBeDefined()
    expect(screen.getByText("Terça, 10/11")).toBeDefined()
  })

  test("offers a new try when it fails", async () => {
    const api = render(() => refusal(403, "forbidden", "Você não pode fazer isso."))
    const retry = await screen.findByRole("button", { name: "Tentar de novo" })
    api.handlers[GET] = () => Response.json(asRodrigo())
    fireEvent.click(retry)

    expect(await screen.findByText("Você vai?")).toBeDefined()
  })
})

describe("the draw, in the hero of who runs the game", () => {
  const missing = (missingForDraw: number) =>
    attendanceOf({ counter: { ...attendanceOf().counter, missingForDraw } })

  test.each(["owner", "admin", "moderator"] as const)("the %s goes to it", async (role) => {
    await open(missing(0), { role })
    tap("Sortear times")

    expect(navigation.push).toHaveBeenCalledExactlyOnceWith(`/g/${SLUG}/sessions/${session.id}/draw`)
  })

  test.each([
    [1, "Falta 1 jogador"],
    [7, "Faltam 7 jogadores"],
  ])("RN-041: with %i missing, is off and says %s", async (count, label) => {
    await open(missing(count), { role: "admin" })

    expect(button(label).hasAttribute("disabled")).toBe(true)
    expect(queryButton("Sortear times")).toBeNull()
  })

  test("the player has the answer instead", async () => {
    await open(asRodrigo())

    expect(screen.getByText("Você vai?")).toBeDefined()
    expect(queryButton("Sortear times")).toBeNull()
  })
})
