import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { CurrentSessionResponse, GroupRole, Venue } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { COURTS_PATH, courtOf } from "../../../../../../../features/courts/test-support"
import { SESSION } from "../../../../../../../features/group-shell/testing"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import { currentOf, later, sessionOf, SESSIONS_PATH } from "../../../../../../../features/sessions/test-support"
import { comeBackToTab, expectChangeNotice, settle, signInOnAnotherTab } from "../../../../../../../features/access/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", "new"],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const CURRENT = `GET ${SESSIONS_PATH}/current`
const COURTS = `GET ${COURTS_PATH}`
const CREATE = `POST ${SESSIONS_PATH}`

const arena = courtOf({ name: "Arena", isDefault: true })
const sesc = courtOf({ name: "Sesc Pompeia" })
const closed = courtOf({ name: "Quadra antiga", isArchived: true })
const created = sessionOf()

const sameDay = () =>
  Response.json(
    { code: "session_same_day", message: "Já existe um jogo neste dia.", details: { startsAt: "2026-11-10T23:00:00.000Z" } },
    { status: 409 }
  )
const inProgress = () => refusal(409, "session_in_progress", "Tem um jogo rolando agora.")
const accept = () => Response.json(created, { status: 201 })

const stillSignedIn = { data: SESSION, error: null }

beforeEach(() => {
  auth.getSession.mockResolvedValue(stillSignedIn)
  navigation.slug = SLUG
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

type Options = {
  current?: Partial<CurrentSessionResponse>
  venues?: Venue[]
  role?: GroupRole
  handlers?: Parameters<typeof stubApi>[0]
}

function render({ current, venues = [sesc, closed, arena], role = "moderator", handlers }: Options = {}) {
  const api = stubApi({
    [CURRENT]: () => Response.json(currentOf({ suggestedStartsAt: "2026-11-11T01:00:00.000Z", ...current })),
    [COURTS]: () => Response.json({ venues }),
    ...handlers,
  })
  return { ...api, queryClient: renderInGroup(<Page />, role) }
}

async function open(options?: Options) {
  const api = render(options)
  await screen.findByLabelText("Dia")
  return api
}

const day = () => screen.getByLabelText<HTMLInputElement>("Dia")
const hour = () => screen.getByLabelText<HTMLInputElement>("Hora")
const court = () => screen.getByRole("combobox", { name: "Quadra" })
const submitButton = () => screen.getByRole("button", { name: "Marcar o jogo" })
const set = (field: HTMLInputElement, value: string) => fireEvent.change(field, { target: { value } })
const errorOf = (field: HTMLElement) => document.getElementById(field.getAttribute("aria-describedby") ?? "")?.textContent

function submit() {
  submitButton().focus()
  fireEvent.click(submitButton())
}

async function openCourts() {
  fireEvent.click(court())
  await screen.findByRole("option", { name: "Arena" })
}

function chooseCourt(name: string) {
  const option = screen.getByRole("option", { name })
  // Base UI ignores a click that did not start on the option.
  fireEvent.pointerDown(option)
  fireEvent.click(option)
}

describe("UC-06: what comes filled in", () => {
  test("the day and hour that the API suggests, and the default court", async () => {
    await open()

    expect([day().value, hour().value]).toEqual(["2026-11-10", "22:00"])
    expect(court().textContent).toContain("Arena")
  })

  test("no day nor hour for the first game", async () => {
    await open({ current: { suggestedStartsAt: null } })

    expect([day().value, hour().value]).toEqual(["", ""])
  })

  test("only the active courts can be chosen", async () => {
    await open()
    await openCourts()

    expect(screen.getAllByRole("option").map(({ textContent }) => textContent)).toEqual(["Sesc Pompeia", "Arena"])
  })

  test.each([
    [6, "Dá 6 partidas de 10 min."],
    [1, "Dá 1 partida de 10 min."],
  ])("the summary with %i planned", async (plannedMatches, text) => {
    await open({ current: { newSession: { plannedMatches, matchDurationMin: 10 } } })

    expect(screen.getByText((_, element) => element?.tagName === "P" && element.textContent === text)).toBeDefined()
  })
})

describe("scheduling", () => {
  test("sends what is on the screen, and opens the game", async () => {
    const api = await open({ handlers: { [CREATE]: accept } })
    set(day(), "2026-11-17")
    set(hour(), "20:30")
    await openCourts()
    chooseCourt("Sesc Pompeia")
    submit()

    expect(await screen.findByText("Jogo marcado. Agora é a turma confirmar.")).toBeDefined()
    expect(api.writes()).toEqual([
      { route: CREATE, body: { startsAt: "2026-11-17T23:30:00.000Z", venueId: sesc.id, confirmSameDay: false } },
    ])
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(`/g/${SLUG}/sessions/${created.id}`)
  })

  test("reads the hour as the one of São Paulo, on a device in Tokyo", async () => {
    vi.stubEnv("TZ", "Asia/Tokyo")
    const api = await open({ handlers: { [CREATE]: accept } })
    expect([day().value, hour().value]).toEqual(["2026-11-10", "22:00"])
    submit()

    await screen.findByText("Jogo marcado. Agora é a turma confirmar.")
    expect(api.writes()[0]?.body).toMatchObject({ startsAt: "2026-11-11T01:00:00.000Z" })
  })

  test("accepts a day that is gone", async () => {
    const api = await open({ handlers: { [CREATE]: accept } })
    set(day(), "2020-01-07")
    submit()

    await screen.findByText("Jogo marcado. Agora é a turma confirmar.")
    expect(api.writes()[0]?.body).toMatchObject({ startsAt: "2020-01-08T01:00:00.000Z" })
  })

  test("sends once when tapped twice, and says that it is busy", async () => {
    const api = await open({ handlers: { [CREATE]: () => new Promise(() => {}) } })
    fireEvent.click(submitButton())
    fireEvent.click(submitButton())

    await waitFor(() => expect(submitButton().getAttribute("aria-busy")).toBe("true"))
    expect(day().readOnly).toBe(true)
    expect(api.writes()).toHaveLength(1)
  })

  test.each([
    ["Dia", "", "20:00"],
    ["Hora", "2026-11-10", ""],
    ["Dia", "2199-01-01", "20:00"],
  ])("points at the field %s, without asking the API", async (label, date, time) => {
    const api = await open()
    set(day(), date)
    set(hour(), time)
    submit()

    const field = screen.getByLabelText(label)
    expect(errorOf(field)).toBe("Escolha um dia e uma hora válidos.")
    expect(screen.getAllByRole("alert")).toHaveLength(1)
    expect(document.activeElement).toBe(field)
    expect(api.writes()).toEqual([])
  })

  test("keeps what was typed when the API cannot answer, and tries again", async () => {
    const busy = "Muita gente mexendo neste jogo agora. Tenta de novo."
    const api = await open({ handlers: { [CREATE]: () => refusal(503, "session_busy", busy) } })
    set(hour(), "21:15")
    submit()

    expect((await screen.findByRole("alert")).textContent).toBe(busy)
    expect(hour().value).toBe("21:15")

    api.handlers[CREATE] = accept
    submit()
    expect(await screen.findByText("Jogo marcado. Agora é a turma confirmar.")).toBeDefined()
  })

  test("sends nothing when somebody else signed in on another tab", async () => {
    const api = await open({ handlers: { [CREATE]: accept } })
    await signInOnAnotherTab({ ...api, ...auth })
    submit()

    await expectChangeNotice("O jogo não foi marcado.")
    expect(api.writes()).toEqual([])
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test("the game created for the previous account is not stored for the next one", async () => {
    const { response, answer } = later()
    const api = await open({ handlers: { [CREATE]: () => response } })
    await signInOnAnotherTab({ ...api, ...auth })
    auth.getSession.mockResolvedValueOnce(stillSignedIn)
    submit()
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    await comeBackToTab(api.queryClient)
    answer(accept())
    await act(settle)

    expect(api.queryClient.getQueryData(["groups", SLUG, "sessions", "detail", created.id])).toBeUndefined()
    expect(screen.queryByText(/Jogo marcado/)).toBeNull()
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test("sends nothing when the session is over, and keeps the form to sign in and try again", async () => {
    const api = await open({ handlers: { [CREATE]: accept } })
    set(hour(), "21:15")
    auth.getSession.mockResolvedValue({ data: null, error: null })
    submit()

    expect(await screen.findByRole("link", { name: "Entrar em outra aba" })).toBeDefined()
    expect(api.writes()).toEqual([])
    expect(hour().value).toBe("21:15")
  })

  test("points at the court that was deleted meanwhile", async () => {
    const api = await open({ handlers: { [CREATE]: () => refusal(404, "not_found", "Não encontramos.") } })
    await openCourts()
    chooseCourt("Sesc Pompeia")
    api.handlers[COURTS] = () => Response.json({ venues: [arena] })
    submit()

    await waitFor(() => expect(errorOf(court())).toBe("Escolha uma das quadras ativas do grupo."))
    expect(screen.getAllByRole("alert")).toHaveLength(1)
    expect(document.activeElement).toBe(court())
    await waitFor(() => expect(court().textContent).toContain("Escolha a quadra"))
  })

  test("points at the court that was archived meanwhile, and does not pick another by itself", async () => {
    const api = await open({
      handlers: { [CREATE]: () => refusal(409, "venue_archived", "Essa quadra está arquivada.") },
    })
    await openCourts()
    chooseCourt("Sesc Pompeia")
    api.handlers[COURTS] = () => Response.json({ venues: [arena, { ...sesc, isArchived: true }] })
    submit()

    await waitFor(() => expect(errorOf(court())).toBe("Essa quadra está arquivada."))
    await waitFor(() => expect(court().textContent).toContain("Escolha a quadra"))
  })
})

describe("RN-030: another game on the day", () => {
  test("the same time is an error of the hour, which goes away with a new one", async () => {
    await open({
      handlers: { [CREATE]: () => refusal(409, "session_already_exists", "Já tem um jogo marcado neste dia e hora.") },
    })
    submit()

    await waitFor(() => expect(errorOf(hour())).toBe("Já tem um jogo marcado neste dia e hora."))
    expect(screen.getAllByRole("alert")).toHaveLength(1)
    expect(document.activeElement).toBe(hour())

    set(hour(), "21:00")
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("the same day asks first, and creates only with the confirmation", async () => {
    const api = await open({ handlers: { [CREATE]: sameDay } })
    submit()

    const dialog = within(await screen.findByRole("alertdialog", { name: "Já existe o jogo das 20h." }))
    expect(dialog.getByText("Criar outro às 22h?")).toBeDefined()
    expect(navigation.replace).not.toHaveBeenCalled()

    api.handlers[CREATE] = accept
    fireEvent.click(dialog.getByRole("button", { name: "Criar outro" }))
    expect(await screen.findByText("Jogo marcado. Agora é a turma confirmar.")).toBeDefined()
    expect(api.writes().map(({ body }) => (body as { confirmSameDay: boolean }).confirmSameDay)).toEqual([false, true])
  })

  test("giving up creates nothing, and gives the focus back", async () => {
    const api = await open({ handlers: { [CREATE]: sameDay } })
    api.handlers[CURRENT] = () => Response.json(currentOf({ suggestedStartsAt: "2026-11-17T23:00:00.000Z" }))
    submit()
    const dialog = within(await screen.findByRole("alertdialog"))
    await waitFor(() => expect(api.reads().filter(({ route }) => route === CURRENT)).toHaveLength(2))
    fireEvent.click(dialog.getByRole("button", { name: "Cancelar" }))

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(submitButton()))
    expect([day().value, hour().value]).toEqual(["2026-11-10", "22:00"])
    expect(screen.queryByRole("alert")).toBeNull()
    expect(api.writes()).toHaveLength(1)
    expect(navigation.replace).not.toHaveBeenCalled()
  })
})

describe("RN-021: a game in progress", () => {
  const running = sessionOf({ status: "in_progress" })

  function expectLocked() {
    expect(screen.getByRole("alert").textContent).toContain("Tem um jogo rolando agora.")
    expect(screen.getByRole("link", { name: "Abrir o jogo" }).getAttribute("href")).toBe(
      `/g/${SLUG}/sessions/${running.id}`
    )
    expect([day().disabled, hour().disabled]).toEqual([true, true])
    expect(court().hasAttribute("data-disabled")).toBe(true)
    expect(submitButton().getAttribute("aria-disabled")).toBe("true")
  }

  test("locks the form and leads to it", async () => {
    const api = await open({ current: { session: running } })

    expectLocked()
    submit()
    expect(api.writes()).toEqual([])
  })

  test("that started meanwhile is refused by the API, and then the screen leads to it", async () => {
    const api = await open({ handlers: { [CREATE]: inProgress } })
    api.handlers[CURRENT] = () => Response.json(currentOf({ session: running }))
    submit()

    await screen.findByRole("link", { name: "Abrir o jogo" })
    expectLocked()
    expect(document.activeElement).toBe(submitButton())
  })

  test("one that is only scheduled locks nothing", async () => {
    await open({ current: { session: sessionOf() } })

    expect(screen.queryByRole("alert")).toBeNull()
    expect(day().disabled).toBe(false)
  })
})

describe("the other states", () => {
  test("a player is told who can schedule, and nothing is read", async () => {
    const api = render({ role: "player" })

    expect(await screen.findByRole("heading", { level: 2, name: "Só quem é admin ou moderador marca jogo." })).toBeDefined()
    expect(screen.getByRole("link", { name: "Ir para a aba Jogo" }).getAttribute("href")).toBe(`/g/${SLUG}/game`)
    expect(screen.queryByLabelText("Dia")).toBeNull()
    expect(api.reads()).toEqual([])
  })

  test("says that it is loading", async () => {
    render({ handlers: { [COURTS]: () => new Promise(() => {}) } })

    expect(await screen.findByRole("status", { name: "Carregando" })).toBeDefined()
    expect(screen.queryByRole("button", { name: "Marcar o jogo" })).toBeNull()
  })

  test("keeps the focus of the title when the form arrives", async () => {
    render()
    const title = await screen.findByRole("heading", { level: 1, name: "Novo jogo" })
    title.focus()
    await screen.findByLabelText("Dia")

    expect(document.activeElement).toBe(title)
  })

  test.each([CURRENT, COURTS])("offers a new try when %s fails", async (route) => {
    const api = render({ handlers: { [route]: () => refusal(403, "forbidden", "Você não pode fazer isso.") } })
    const retry = await screen.findByRole("button", { name: "Tentar de novo" })
    api.handlers[route] = () =>
      Response.json(route === CURRENT ? currentOf() : { venues: [arena] })
    fireEvent.click(retry)

    expect(await screen.findByLabelText("Dia")).toBeDefined()
  })

  test("without an active court, leads to the courts", async () => {
    render({ venues: [closed] })

    expect(await screen.findByRole("heading", { level: 2, name: "Nenhuma quadra ativa." })).toBeDefined()
    expect(screen.getByRole("link", { name: "Ver quadras" }).getAttribute("href")).toBe(`/g/${SLUG}/manage/courts`)
  })
})
