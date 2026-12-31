import { StrictMode } from "react"
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { DrawPreviewResponse, GroupRole, PlayerIdentity, Session } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { forgetSignedOutAccount } from "../../../../../../../../features/access/sign-out"
import { PELADA, SESSION } from "../../../../../../../../features/group-shell/testing"
import { answerLeaving, closeTab, isAskingToLeave } from "../../../../../../../../features/navigation/test-support"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../../features/players/test-support"
import {
  changeAccess,
  currentOf,
  identityOf,
  later,
  previewOf,
  sessionOf,
  sessionTeamsOf,
  SESSIONS_PATH,
  signInAsMarta,
} from "../../../../../../../../features/sessions/test-support"
import { expectChangeNotice, OTHER_SESSION, signInOnAnotherTab } from "../../../../../../../../features/access/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "draw"],
}))
vi.mock("../../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const base = sessionOf()
const session: Session = { ...base, config: { ...base.config, fieldPlayersPerTeam: 3 } }
const PATH = `${SESSIONS_PATH}/${session.id}`
const PREVIEW = `POST ${PATH}/draw/preview`
const SAVE = `PUT ${PATH}/draw`
const GAME_PATH = `/g/${SLUG}/sessions/${session.id}`

const REPEATED = "Não há outra divisão possível. Os times são os mesmos."
const CHANGED = "A presença ou os times mudaram. Sorteia de novo."
const LOCKED = "A 1ª partida já começou. Os times estão definidos."
const BUSY = "Muita gente mexendo neste jogo agora. Tenta de novo."

const ana = identityOf("Ana", { elo: 1300 })
const bia = identityOf("Bia")
const caio = identityOf("Caio")
const duda = identityOf("Duda", { type: "guest" })
const enzo = identityOf("Enzo")
const gil = identityOf("Gil")
const hugo = identityOf("Hugo")
const everybody = [ana, bia, caio, duda, enzo, gil, hugo]
const first = previewOf([[gil, ana, bia], [hugo, caio, duda]], { queue: [enzo] })
const second = previewOf([[gil, ana, caio], [hugo, bia, enzo]], { queue: [duda], attendanceVersion: "v2" })

const idsOf = (players: readonly PlayerIdentity[]) => players.map(({ id }) => id)
const sentTeams = ({ teams }: DrawPreviewResponse) => teams.map(({ players }) => idsOf(players))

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

type Opening = { role?: GroupRole; game?: Partial<Session>; preview?: () => Response | Promise<Response> }

function render({ role = "admin", game, preview = () => Response.json(first) }: Opening = {}) {
  const api = stubApi({ [`GET ${PATH}`]: () => Response.json({ ...session, ...game }), [PREVIEW]: preview })
  const queryClient = renderInGroup(<Page />, role)
  return { ...api, queryClient }
}

async function open(opening: Opening = {}) {
  const api = render(opening)
  await screen.findByRole("heading", { name: "Time Amarelo" })
  await waitFor(() => expect(teams().getAttribute("aria-busy")).toBe("false"))
  return api
}

const drawn = { status: "drawn" as const, teams: sessionTeamsOf([gil, ana, bia], [hugo, caio, duda]), queue: [enzo] }

const button = (name: string) => screen.getByRole("button", { name })
const redraw = () => button("Ressortear")
const save = () => button("Salvar times")
const isDisabled = (element: HTMLElement) =>
  element.hasAttribute("disabled") || element.getAttribute("aria-disabled") === "true"
const teams = () => screen.getByRole("region", { name: "Times" })
const sectionOf = (name: string) => screen.getByRole("heading", { name }).closest("section")!
const namesIn = (name: string) =>
  [...sectionOf(name).querySelectorAll('[data-slot="list-row"]')].map(
    (row) => everybody.find(({ name: player }) => within(row as HTMLElement).queryByText(player))?.name
  )
const balanceOf = (name: string) => sectionOf(name).querySelector('[data-slot="draw-balance"]')?.textContent
const rowOf = (name: string) => screen.getByText(name).closest("button")!
const teamSize = { code: "team_size", playersPerTeam: 3 } as const
const TEAM_SIZE = "Cada time precisa de 3 jogadores."
/** What a screen reader says of the button after its name. */
const reasonOfSave = () => document.getElementById(save().getAttribute("aria-describedby") ?? "")?.textContent
const news = () => screen.getByRole("status", { name: "Andamento do sorteio" }).textContent

async function openSheet(name: string) {
  const row = rowOf(name)
  row.focus()
  fireEvent.click(row)
  return within(await screen.findByRole("dialog", { name: `Mover ${name} para` }))
}

async function move(name: string, place: string) {
  const sheet = await openSheet(name)
  fireEvent.click(sheet.getByRole("button", { name: place }))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
}

describe("drawing", () => {
  test("opens with a draw in the mode of the session", async () => {
    const api = await open()

    expect(api.writes()).toEqual([
      { route: PREVIEW, body: { mode: "balanced", teams: [], queue: [], keepTeams: false } },
    ])
    expect(button("Equilibrado").getAttribute("aria-pressed")).toBe("true")
    expect([namesIn("Time Amarelo"), namesIn("Time Vermelho"), namesIn("Fila · 1")]).toEqual([
      ["Gil", "Ana", "Bia"],
      ["Hugo", "Caio", "Duda"],
      ["Enzo"],
    ])
    expect(screen.getByText("6 de linha · 2 times")).toBeDefined()
    expect(balanceOf("Time Amarelo")).toBe("ELO médio 1200 · 0 gol por partida")
    expect(rowOf("Duda").textContent).toContain("Convidado · ELO 1200")
    expect(news()).toBe("Times sorteados.")
  })

  test("draws once, even when React mounts the screen twice", async () => {
    const api = stubApi({ [`GET ${PATH}`]: () => Response.json(session), [PREVIEW]: () => Response.json(first) })
    renderInGroup(
      <StrictMode>
        <Page />
      </StrictMode>,
      "admin"
    )

    await screen.findByRole("heading", { name: "Time Amarelo" })
    expect(api.writes()).toHaveLength(1)
  })

  test("draws again, sending the teams on the screen to avoid them", async () => {
    const api = await open()
    api.handlers[PREVIEW] = () => Response.json(second)
    fireEvent.click(redraw())

    await waitFor(() => expect(namesIn("Time Amarelo")).toEqual(["Gil", "Ana", "Caio"]))
    expect(api.writes()[1]?.body).toEqual({ mode: "balanced", teams: sentTeams(first), queue: [], keepTeams: false })
    expect(screen.queryByText(REPEATED)).toBeNull()
  })

  test("another mode draws at once", async () => {
    const api = await open()
    api.handlers[PREVIEW] = () => Response.json(second)
    fireEvent.click(button("Aleatório"))

    await waitFor(() => expect(namesIn("Time Amarelo")).toEqual(["Gil", "Ana", "Caio"]))
    expect(api.writes()[1]?.body).toMatchObject({ mode: "random", keepTeams: false })
    expect(button("Aleatório").getAttribute("aria-pressed")).toBe("true")
  })

  test.each([
    [503, "session_busy", BUSY],
    [409, "too_many_players", "Tem gente demais para um sorteio só."],
    [429, "too_many_requests", "Muitas tentativas. Espera um pouco."],
  ])("another mode that fails with a %i %s keeps the teams and their mode", async (status, code, message) => {
    const api = await open()
    api.handlers[PREVIEW] = () => refusal(status, code, message)
    fireEvent.click(button("Aleatório"))

    expect((await screen.findByRole("alert")).textContent).toBe(message)
    expect(button("Equilibrado").getAttribute("aria-pressed")).toBe("true")
    expect(namesIn("Time Amarelo")).toEqual(["Gil", "Ana", "Bia"])
  })

  test("RN-219: says when no other division is possible", async () => {
    const api = await open()
    api.handlers[PREVIEW] = () => Response.json({ ...first, repeated: true })
    fireEvent.click(redraw())

    expect((await screen.findByRole("note")).textContent).toBe(REPEATED)
    expect(news()).toBe(REPEATED)
  })

  test("a second tap before the answer sends nothing more", async () => {
    const api = await open()
    api.handlers[PREVIEW] = () => later().response
    const again = redraw()
    fireEvent.click(again)
    fireEvent.click(again)
    fireEvent.click(button("Aleatório"))

    await waitFor(() => expect(api.writes()).toHaveLength(2))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(api.writes()).toHaveLength(2)
    expect(isDisabled(save())).toBe(true)
  })

  test("RN-095: teams of different sizes, and no queue without anybody in it", async () => {
    const uneven = previewOf([[gil, ana, bia, enzo], [hugo, caio, duda]])
    await open({
      game: { config: { ...session.config, leftoverPolicy: "distribute" } },
      preview: () => Response.json(uneven),
    })

    expect(namesIn("Time Amarelo")).toHaveLength(4)
    expect(screen.queryByRole("heading", { name: /^Fila/ })).toBeNull()
    expect(isDisabled(save())).toBe(false)
    const sheet = await openSheet("Ana")
    expect(sheet.getAllByRole("button").map(({ textContent }) => textContent)).toEqual(["Time Vermelho", "Fechar"])
  })
})

describe("RN-220: the summary by role", () => {
  const attributes = { positions: { defense: 1, midfield: 2, attack: 1 }, skill: 8, pace: 7 }
  const withAttributes = previewOf([[gil, ana, bia], [hugo, caio, duda]], {
    summaryOf: () => ({ averageElo: 1238.4, goalsPerMatch: 1.4, attributes }),
  })

  test.each(["balanced", "random"] as const)("shows the attributes when they come, in the mode %s", async (drawMode) => {
    await open({ game: { config: { ...session.config, drawMode } }, preview: () => Response.json(withAttributes) })

    expect(balanceOf("Time Amarelo")).toBe(
      "ELO médio 1238 · 1,4 gol por partida1 recuado · 2 meio · 1 avançado · habilidade 8 · velocidade 7"
    )
  })

  test("the moderator, who does not receive them, sees none", async () => {
    await open({ role: "moderator" })

    expect(balanceOf("Time Amarelo")).toBe("ELO médio 1200 · 0 gol por partida")
    expect(document.body.textContent).not.toMatch(/habilidade|velocidade|recuado|avançado/)
  })

  describe("once the reader is not who they were for", () => {
    const openWithAttributes = async () => {
      const opened = await open({ preview: () => Response.json(withAttributes) })
      expect(document.body.textContent).toContain("habilidade 8")
      opened.handlers[PREVIEW] = () => Response.json(first)
      return opened
    }

    async function expectNoAttributes({ queryClient }: Awaited<ReturnType<typeof open>>) {
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(document.body.textContent).not.toMatch(/habilidade|velocidade|recuado/)
      const kept = [...queryClient.getQueryCache().getAll(), ...queryClient.getMutationCache().getAll()]
      const stored = [localStorage, sessionStorage].map((storage) => ({ ...storage }))
      expect(JSON.stringify([kept.map(({ state }) => state), stored])).not.toMatch(/"skill|"pace|"positions/)
    }

    test("the admin who became a moderator draws again, without them", async () => {
      const opened = await openWithAttributes()
      await changeAccess(opened.queryClient, (access) => ({
        ...access,
        groups: access.groups.map((group) => ({ ...group, role: "moderator" })),
      }))

      expect(await screen.findByRole("heading", { name: "Time Amarelo" })).toBeDefined()
      await waitFor(() => expect(opened.writes()).toHaveLength(2))
      await expectNoAttributes(opened)
    })

    test("an answer for the admin that comes after they became a moderator is not shown", async () => {
      const opened = await openWithAttributes()
      const { response, answer } = later()
      opened.handlers[PREVIEW] = () => response
      fireEvent.click(redraw())
      await waitFor(() => expect(opened.writes()).toHaveLength(2))
      opened.handlers[PREVIEW] = () => Response.json(first)
      await changeAccess(opened.queryClient, (access) => ({
        ...access,
        groups: access.groups.map((group) => ({ ...group, role: "moderator" })),
      }))
      answer(Response.json(withAttributes))

      await waitFor(() => expect(balanceOf("Time Amarelo")).toBe("ELO médio 1200 · 0 gol por partida"))
      await expectNoAttributes(opened)
    })

    test("signing out leaves none", async () => {
      const opened = await openWithAttributes()
      await act(async () => forgetSignedOutAccount(opened.queryClient))

      await expectNoAttributes(opened)
    })

    test("going to another group leaves none", async () => {
      const opened = await openWithAttributes()
      navigation.slug = PELADA
      navigation.sessionId = sessionOf().id
      await changeAccess(opened.queryClient, (access) => ({ ...access }))

      await expectNoAttributes(opened)
    })
  })

  test("they stay in no cache once the screen is gone", async () => {
    const { queryClient } = await open({ preview: () => Response.json(withAttributes) })
    cleanup()
    await new Promise((resolve) => setTimeout(resolve, 20))

    const kept = [...queryClient.getQueryCache().getAll(), ...queryClient.getMutationCache().getAll()]
    expect(JSON.stringify(kept.map(({ state }) => state.data))).not.toMatch(/"skill"|"pace"|"positions"/)
  })
})

describe("moving a player by hand", () => {
  test("shows at once, and the summary comes from the API", async () => {
    const api = await open()
    const { response, answer } = later()
    api.handlers[PREVIEW] = () => response
    const sheet = await openSheet("Ana")
    expect(sheet.getAllByRole("button").map(({ textContent }) => textContent)).toEqual([
      "Time Vermelho",
      "Fila",
      "Fechar",
    ])
    fireEvent.click(sheet.getByRole("button", { name: "Time Vermelho" }))

    await waitFor(() => expect(namesIn("Time Vermelho")).toEqual(["Hugo", "Caio", "Duda", "Ana"]))
    await waitFor(() => expect(api.writes()).toHaveLength(2))
    expect(api.writes()[1]?.body).toEqual({
      mode: "balanced",
      teams: [idsOf([gil, bia]), idsOf([hugo, caio, duda, ana])],
      queue: [enzo.id],
      keepTeams: true,
      attendanceVersion: "v1",
    })
    const summaryOf = (index: number) => ({ averageElo: index === 0 ? 1200 : 1233.3, goalsPerMatch: 0 })
    answer(Response.json(previewOf([[gil, bia], [hugo, caio, duda, ana]], { queue: [enzo], summaryOf })))
    await waitFor(() => expect(balanceOf("Time Vermelho")).toBe("ELO médio 1233 · 0 gol por partida"))
    expect(news()).toBe("Ana foi para o Time Vermelho.")
  })

  test("the focus goes with the player", async () => {
    const api = await open()
    api.handlers[PREVIEW] = () => Response.json(previewOf([[gil, ana], [hugo, caio, duda]], { queue: [enzo, bia] }))
    await move("Bia", "Fila")

    await waitFor(() => expect(document.activeElement).toBe(rowOf("Bia")))
    await waitFor(() => expect(news()).toBe("Bia foi para a fila."))
    expect(document.activeElement).toBe(rowOf("Bia"))
    expect(namesIn("Fila · 2")).toEqual(["Enzo", "Bia"])
  })

  test("closing without choosing gives the focus back and sends nothing", async () => {
    const api = await open()
    const sheet = await openSheet("Ana")
    fireEvent.click(sheet.getByRole("button", { name: "Fechar" }))

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(rowOf("Ana")))
    expect(api.writes()).toHaveLength(1)
  })

  test("RN-042: teams that the API refuses cannot be saved, and the button has the reason", async () => {
    const api = await open()
    expect(isDisabled(save())).toBe(false)
    expect(reasonOfSave()).toBeUndefined()
    const { response, answer } = later()
    api.handlers[PREVIEW] = () => response
    await move("Ana", "Time Vermelho")
    expect(isDisabled(save())).toBe(true)
    expect(screen.queryByRole("alert")).toBeNull()

    const uneven = previewOf([[gil, bia], [hugo, caio, duda, ana]], { queue: [enzo], saveRefusal: teamSize })
    answer(Response.json(uneven))
    expect((await screen.findByRole("alert")).textContent).toBe(TEAM_SIZE)
    expect(reasonOfSave()).toBe(TEAM_SIZE)
    expect(isDisabled(save())).toBe(true)

    api.handlers[PREVIEW] = () => Response.json(first)
    await move("Ana", "Time Amarelo")
    await waitFor(() => expect(isDisabled(save())).toBe(false))
    expect(screen.queryByRole("alert")).toBeNull()
    expect(reasonOfSave()).toBeUndefined()
  })

  test.each([
    ["another draw", async () => void fireEvent.click(redraw())],
    ["another move", () => move("Caio", "Fila")],
  ])("the reason leaves while the answer to %s is on its way", async (_, ask) => {
    const api = await open({ preview: () => Response.json({ ...first, saveRefusal: teamSize }) })
    expect(reasonOfSave()).toBe(TEAM_SIZE)
    api.handlers[PREVIEW] = () => later().response
    await ask()

    await waitFor(() => expect(api.writes()).toHaveLength(2))
    await waitFor(() => expect(screen.queryByText(TEAM_SIZE)).toBeNull())
    expect(reasonOfSave()).toBeUndefined()
    expect(isDisabled(save())).toBe(true)
  })

  const failures = [
    ["busy", () => refusal(503, "session_busy", BUSY)],
    ["limited", () => refusal(429, "too_many_requests", "Espera um pouco.")],
    ["unreachable", () => Promise.reject(new TypeError("Failed to fetch"))],
  ] as const

  test.each(failures)("with the API %s, the teams that come back can still be saved", async (_, fail) => {
    const api = await open()
    api.handlers[PREVIEW] = fail
    await move("Ana", "Fila")
    await screen.findByRole("alert")
    expect(namesIn("Time Amarelo")).toEqual(["Gil", "Ana", "Bia"])
    expect(isDisabled(save())).toBe(false)

    fireEvent.click(redraw())
    await waitFor(() => expect(api.writes()).toHaveLength(3))
    await waitFor(() => expect(isDisabled(save())).toBe(false))
    api.handlers[SAVE] = () => Response.json({ ...session, ...drawn })
    fireEvent.click(save())
    await waitFor(() => expect(api.writes().at(-1)?.body).toMatchObject({ teams: sentTeams(first), queue: [enzo.id] }))
  })

  test("teams that could not be saved do not open saving when they come back", async () => {
    const api = await open({ preview: () => Response.json({ ...first, saveRefusal: teamSize }) })
    api.handlers[PREVIEW] = () => refusal(503, "session_busy", BUSY)
    await move("Ana", "Fila")

    // By the text, because the alert of before is the reason of the teams.
    expect(await screen.findByText(BUSY)).toBeDefined()
    expect(screen.getAllByRole("alert")).toHaveLength(1)
    expect(screen.queryByText(TEAM_SIZE)).toBeNull()
    expect(isDisabled(save())).toBe(true)
    expect(reasonOfSave()).toBe(BUSY)
  })

  test.each([
    ["attendance_changed", CHANGED],
    ["teams_locked", LOCKED],
  ])("saving stays closed after %s", async (code, message) => {
    const api = await open()
    api.handlers[PREVIEW] = () => refusal(409, code, message)
    await move("Ana", "Fila")

    expect((await screen.findByRole("alert")).textContent).toBe(message)
    expect(isDisabled(save())).toBe(true)
    expect(reasonOfSave()).toBe(message)
  })

  test("a failure takes the player back, with the focus and the reason", async () => {
    const api = await open()
    const { response, answer } = later()
    api.handlers[PREVIEW] = () => response
    await move("Ana", "Fila")
    await waitFor(() => expect(document.activeElement).toBe(rowOf("Ana")))
    answer(refusal(503, "session_busy", BUSY))

    await waitFor(() => expect(namesIn("Time Amarelo")).toEqual(["Gil", "Ana", "Bia"]))
    expect(screen.getByRole("alert").textContent).toBe(BUSY)
    expect(document.activeElement).toBe(rowOf("Ana"))
  })

  test("sends the version of the last answer, and an old one keeps the teams and closes saving", async () => {
    const api = await open()
    api.handlers[PREVIEW] = () =>
      Response.json(previewOf([[gil, bia], [hugo, caio, duda]], { queue: [enzo, ana], attendanceVersion: "v2" }))
    await move("Ana", "Fila")
    await waitFor(() => expect(news()).toContain("Ana foi"))
    api.handlers[PREVIEW] = () => Response.json({ ...first, attendanceVersion: "v3" })
    await move("Ana", "Time Amarelo")
    await waitFor(() => expect(isDisabled(save())).toBe(false))
    api.handlers[PREVIEW] = () => refusal(409, "attendance_changed", CHANGED)
    await move("Caio", "Fila")

    expect((await screen.findByRole("alert")).textContent).toBe(CHANGED)
    expect(api.writes().slice(1).map(({ body }) => (body as { attendanceVersion?: string }).attendanceVersion)).toEqual([
      "v1",
      "v2",
      "v3",
    ])
    expect(namesIn("Time Vermelho")).toEqual(["Hugo", "Caio", "Duda"])
    expect(namesIn("Fila · 1")).toEqual(["Enzo"])
    expect(isDisabled(save())).toBe(true)
    expect(isDisabled(redraw())).toBe(false)
  })

  test("while an answer is on its way, a row opens nothing and the modes are off", async () => {
    const api = await open()
    const { response, answer } = later()
    api.handlers[PREVIEW] = () => response
    fireEvent.click(redraw())
    await waitFor(() => expect(isDisabled(button("Aleatório"))).toBe(true))
    expect(isDisabled(button("Equilibrado"))).toBe(true)
    fireEvent.click(rowOf("Caio"))
    fireEvent.click(button("Aleatório"))
    expect(screen.queryByRole("dialog")).toBeNull()

    answer(Response.json(second))
    await waitFor(() => expect(isDisabled(button("Aleatório"))).toBe(false))
    expect(api.writes()).toHaveLength(2)
    await openSheet("Caio")
  })
})

describe("saving", () => {
  test("sends what is on the screen, tells it and goes to the game", async () => {
    const { queryClient, ...api } = await open()
    const currentKey = ["groups", SLUG, "sessions", "current"]
    const attendanceKey = ["groups", SLUG, "sessions", "attendance", session.id]
    queryClient.setQueryData(currentKey, currentOf({ session }))
    queryClient.setQueryData(attendanceKey, { players: [] })
    const saved = { ...session, ...drawn }
    api.handlers[SAVE] = () => Response.json(saved)
    fireEvent.click(save())
    fireEvent.click(save())

    expect(await screen.findByText("Times salvos. Agora é na quadra.")).toBeDefined()
    expect(api.writes().slice(1)).toEqual([
      { route: SAVE, body: { teams: sentTeams(first), queue: [enzo.id], attendanceVersion: "v1" } },
    ])
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(GAME_PATH)
    expect(closeTab()).toBe(false)
    expect(queryClient.getQueryData(["groups", SLUG, "sessions", "detail", session.id])).toEqual(saved)
    expect(queryClient.getQueryState(currentKey)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(attendanceKey)?.isInvalidated).toBe(true)
  })

  test("with an attendance that changed, the teams stay and drawing again solves it", async () => {
    const api = await open()
    api.handlers[SAVE] = () => refusal(409, "attendance_changed", CHANGED)
    fireEvent.click(save())

    expect((await screen.findByRole("alert")).textContent).toBe(CHANGED)
    expect(namesIn("Time Amarelo")).toEqual(["Gil", "Ana", "Bia"])
    expect(isDisabled(save())).toBe(true)
    expect(reasonOfSave()).toBe(CHANGED)
    expect(api.reads()).toHaveLength(2)
    api.handlers[PREVIEW] = () => Response.json(second)
    fireEvent.click(redraw())
    await waitFor(() => expect(screen.queryByText(CHANGED)).toBeNull())
    await waitFor(() => expect(isDisabled(save())).toBe(false))
    api.handlers[SAVE] = () => Response.json({ ...session, ...drawn })
    fireEvent.click(save())

    await waitFor(() => expect(api.writes().at(-1)?.body).toMatchObject({ attendanceVersion: "v2" }))
  })

  test("moving somebody does not make up for an attendance that changed", async () => {
    const api = await open()
    api.handlers[SAVE] = () => refusal(409, "attendance_changed", CHANGED)
    fireEvent.click(save())
    await screen.findByRole("alert")
    api.handlers[PREVIEW] = () => Response.json({ ...first, attendanceVersion: "v2", saveRefusal: teamSize })
    await move("Ana", "Fila")
    await waitFor(() => expect(news()).toContain("Ana foi"))

    expect(isDisabled(save())).toBe(true)
    expect(screen.getByRole("alert").textContent).toBe(CHANGED)
  })

  test("after the 1st match started, says it and leaves nothing to save", async () => {
    const api = await open()
    api.handlers[SAVE] = () => refusal(409, "teams_locked", LOCKED)
    api.handlers[`GET ${PATH}`] = () => Response.json({ ...session, ...drawn, status: "in_progress" })
    save().focus()
    fireEvent.click(save())

    expect(await screen.findByRole("heading", { level: 2, name: LOCKED })).toBeDefined()
    expect(screen.queryByRole("button", { name: "Salvar times" })).toBeNull()
    expect(screen.getByRole("link", { name: "Abrir o jogo" }).getAttribute("href")).toBe(GAME_PATH)
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
    expect(closeTab()).toBe(false)
  })

  test("another failure keeps the teams, to try again", async () => {
    const api = await open()
    api.handlers[SAVE] = () => refusal(503, "session_busy", BUSY)
    fireEvent.click(save())
    expect((await screen.findByRole("alert")).textContent).toBe(BUSY)
    expect(isDisabled(save())).toBe(false)
    expect(reasonOfSave()).toBeUndefined()

    api.handlers[SAVE] = () => Response.json({ ...session, ...drawn })
    fireEvent.click(save())
    expect(await screen.findByText("Times salvos. Agora é na quadra.")).toBeDefined()
  })

  test("sends nothing when somebody else signed in on another tab", async () => {
    const api = await open()
    await signInOnAnotherTab({ ...api, ...auth })
    fireEvent.click(save())

    await expectChangeNotice("Os times não foram salvos.")
    expect(api.writes().filter(({ route }) => route === SAVE)).toEqual([])
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test("draws nothing when somebody else signed in on another tab", async () => {
    const api = await open()
    await signInOnAnotherTab({ ...api, ...auth })
    // The draw of the next account, which opens on its own, is not of this test.
    api.handlers[PREVIEW] = () => later().response
    fireEvent.click(redraw())

    await expectChangeNotice("O sorteio não foi feito.")
    expect(screen.queryByText("Ana")).toBeNull()
  })

  test("the reason of teams that cannot be saved stays when who signed in cannot be read", async () => {
    const api = await open({ preview: () => Response.json({ ...first, saveRefusal: teamSize }) })
    api.handlers["GET /groups"] = () => refusal(429, "rate_limited", "Muitas tentativas.")
    auth.getSession.mockResolvedValue(OTHER_SESSION)
    fireEvent.click(redraw())

    await expectChangeNotice("O sorteio não foi feito.")
    expect(isDisabled(save())).toBe(true)
    expect(reasonOfSave()).toBe(TEAM_SIZE)
  })

  test("moves nobody when somebody else signed in on another tab", async () => {
    const api = await open({ game: drawn })
    await signInOnAnotherTab({ ...api, ...auth })
    api.handlers[PREVIEW] = () => later().response
    const sheet = await openSheet("Ana")
    fireEvent.click(sheet.getByRole("button", { name: "Time Vermelho" }))

    await expectChangeNotice("Os times não mudaram.")
  })
})

const signedInAsMarta = { data: { ...SESSION, user: { ...SESSION.user, id: "u2", email: "marta@email.com" } }, error: null }

describe("somebody else signs in with a request on its way", () => {
  test("the draw of the first one is not shown to them", async () => {
    const { queryClient, handlers, writes } = await open()
    const { response, answer } = later()
    handlers[PREVIEW] = () => response
    fireEvent.click(redraw())
    await waitFor(() => expect(writes()).toHaveLength(2))
    handlers[PREVIEW] = () => later().response
    auth.getSession.mockResolvedValue(signedInAsMarta)
    await signInAsMarta(queryClient)
    answer(Response.json(second))
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(screen.queryByText("Ana")).toBeNull()
  })

  test("the saved teams of the first one are not stored for them", async () => {
    const { queryClient, handlers, writes } = await open()
    const { response, answer } = later()
    handlers[SAVE] = () => response
    fireEvent.click(save())
    await waitFor(() => expect(writes()).toHaveLength(2))
    auth.getSession.mockResolvedValue(signedInAsMarta)
    await signInAsMarta(queryClient)
    answer(Response.json({ ...session, ...drawn }))
    await waitFor(() => expect(queryClient.isMutating({ mutationKey: ["groups", SLUG, "sessions"] })).toBe(0))

    const kept = queryClient.getQueryData<Session>(["groups", SLUG, "sessions", "detail", session.id])
    expect(kept?.status).toBe("preparing")
  })
})

describe("opening while a save is still on its way", () => {
  /** The screen starts over with the save pending, as when the person leaves and comes back. */
  async function startOverWhileSaving(opening?: Opening) {
    const api = await open(opening)
    api.handlers[PREVIEW] = () => Response.json(second)
    fireEvent.click(redraw())
    await waitFor(() => expect(namesIn("Time Amarelo")).toEqual(["Gil", "Ana", "Caio"]))
    const { response, answer } = later()
    api.handlers[SAVE] = () => response
    fireEvent.click(save())
    await waitFor(() => expect(api.writes()).toHaveLength(3))
    await changeAccess(api.queryClient, (access) => ({
      ...access,
      groups: access.groups.map((group) => ({ ...group, role: "moderator" })),
    }))
    // Long enough for a screen that does not wait to read the game and open.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(api.writes()).toHaveLength(3)
    return { ...api, answer }
  }

  const justSaved = {
    ...session,
    status: "drawn" as const,
    teams: sessionTeamsOf([gil, ana, caio], [hugo, bia, enzo]),
    queue: [duda],
  }

  test.each([
    ["the first teams", undefined],
    ["other teams over the saved ones", { game: drawn }],
  ])("%s: once saved, opens with them", async (_, opening) => {
    const { handlers, writes, answer } = await startOverWhileSaving(opening)
    handlers[`GET ${PATH}`] = () => Response.json(justSaved)
    answer(Response.json(justSaved))

    await waitFor(() => expect(namesIn("Time Amarelo")).toEqual(["Gil", "Ana", "Caio"]))
    await waitFor(() => expect(writes()).toHaveLength(4))
    expect(writes()[3]).toMatchObject({ route: PREVIEW, body: { teams: sentTeams(second), keepTeams: true } })
    await waitFor(() => expect(isDisabled(save())).toBe(false))
    expect(closeTab()).toBe(false)
  })

  test("the first teams: once refused, opens with a new draw", async () => {
    const { handlers, writes, answer } = await startOverWhileSaving()
    handlers[PREVIEW] = () => Response.json(first)
    answer(refusal(503, "session_busy", BUSY))

    await waitFor(() => expect(namesIn("Time Amarelo")).toEqual(["Gil", "Ana", "Bia"]))
    expect(writes()[3]?.body).toMatchObject({ teams: [], keepTeams: false })
  })

  test("other teams over the saved ones: once refused, opens with the saved ones", async () => {
    const { handlers, writes, answer } = await startOverWhileSaving({ game: drawn })
    handlers[PREVIEW] = () => Response.json(first)
    answer(refusal(503, "session_busy", BUSY))

    await waitFor(() => expect(namesIn("Time Amarelo")).toEqual(["Gil", "Ana", "Bia"]))
    await waitFor(() => expect(writes()[3]?.body).toMatchObject({ teams: sentTeams(first), keepTeams: true }))
  })
})

describe("with the teams already saved", () => {
  test("opens with them, and only asks for the summary", async () => {
    const api = await open({ game: drawn })

    expect(api.writes()).toEqual([
      { route: PREVIEW, body: { mode: "balanced", teams: sentTeams(first), queue: [enzo.id], keepTeams: true } },
    ])
    expect(namesIn("Time Amarelo")).toEqual(["Gil", "Ana", "Bia"])
    expect(news()).toBe("")
    expect(closeTab()).toBe(false)
  })

  test("shows them before the summary arrives", async () => {
    render({ game: drawn, preview: () => later().response })
    await screen.findByRole("heading", { name: "Time Amarelo" })

    expect(namesIn("Time Vermelho")).toEqual(["Hugo", "Caio", "Duda"])
    expect(balanceOf("Time Amarelo")).toBeUndefined()
    expect(isDisabled(save())).toBe(true)
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("a team without somebody who gave up opens, and players can still be traded", async () => {
    const api = await open({
      game: { ...drawn, teams: sessionTeamsOf([gil, ana, bia], [hugo, caio]) },
      preview: () => Response.json(previewOf([[gil, ana, bia], [hugo, caio]], { queue: [enzo] })),
    })

    expect(namesIn("Time Vermelho")).toEqual(["Hugo", "Caio"])
    expect(isDisabled(save())).toBe(false)
    const saveRefusal = { code: "saved_team_sizes" as const, sizes: [2, 3] }
    api.handlers[PREVIEW] = () =>
      Response.json(previewOf([[gil, ana, bia], [hugo]], { queue: [enzo, caio], saveRefusal }))
    await move("Caio", "Fila")
    await waitFor(() => expect(news()).toContain("Caio foi"))
    expect(reasonOfSave()).toBe("Falta gente para completar. Os times precisam ficar com 2 e 3 jogadores.")
    expect(isDisabled(save())).toBe(true)
  })

  test("an attendance that changed meanwhile does not hold the screen", async () => {
    const api = await open({ game: drawn, preview: () => refusal(409, "attendance_changed", CHANGED) })
    expect(screen.getByRole("alert").textContent).toBe(CHANGED)
    expect(namesIn("Time Amarelo")).toEqual(["Gil", "Ana", "Bia"])

    expect(rowOf("Ana")).toBeNull()

    api.handlers[PREVIEW] = () => Response.json(second)
    fireEvent.click(redraw())
    await waitFor(() => expect(isDisabled(save())).toBe(false))
    expect(screen.queryByText(CHANGED)).toBeNull()
    expect(rowOf("Ana")).not.toBeNull()
  })

  test.each([
    ["busy", () => refusal(503, "session_busy", BUSY), BUSY],
    ["limited", () => refusal(429, "too_many_requests", "Espera um pouco."), "Espera um pouco."],
    ["unreachable", () => Promise.reject(new TypeError("Failed to fetch")), /conex/i],
  ] as const)("when the API is %s, offers a new try before anybody can be moved", async (_, preview, reason) => {
    const api = render({ game: drawn, preview })
    expect(await screen.findByText(reason)).toBeDefined()
    expect(screen.getAllByRole("alert")).toHaveLength(1)
    expect(screen.queryByText("Ana")).toBeNull()
    expect(isDisabled(save())).toBe(true)
    expect(reasonOfSave()).toBe(screen.getByText(reason).textContent)
    expect(isDisabled(redraw())).toBe(false)
    expect(closeTab()).toBe(false)

    api.handlers[PREVIEW] = () => Response.json(first)
    fireEvent.click(button("Tentar de novo"))
    await waitFor(() => expect(isDisabled(save())).toBe(false))
    expect(api.writes().map(({ body }) => body)).toEqual([api.writes()[0]?.body, api.writes()[0]?.body])
    await openSheet("Ana")
  })

  test("the new try takes the teams that somebody else saved meanwhile", async () => {
    const api = render({ game: drawn, preview: () => refusal(503, "session_busy", BUSY) })
    api.handlers[`GET ${PATH}`] = () =>
      Response.json({ ...session, ...drawn, teams: sessionTeamsOf([gil, ana, caio], [hugo, bia, enzo]), queue: [duda] })
    await screen.findByText(BUSY)
    await waitFor(() => expect(api.reads().length).toBeGreaterThan(1))
    api.handlers[PREVIEW] = () => Response.json(second)
    fireEvent.click(button("Tentar de novo"))

    await waitFor(() => expect(isDisabled(save())).toBe(false))
    expect(api.writes()[1]?.body).toMatchObject({ teams: sentTeams(second), queue: [duda.id], keepTeams: true })
    expect(closeTab()).toBe(false)
  })

  test("after a failed opening, a draw without enough people says it, and so does the button", async () => {
    const api = render({ game: drawn, preview: () => refusal(503, "session_busy", BUSY) })
    await screen.findByText(BUSY)
    api.handlers[PREVIEW] = () => refusal(409, "not_enough_players", "Faltam 3 jogadores.")
    fireEvent.click(redraw())

    expect(await screen.findByRole("heading", { level: 2, name: "Faltam 3 jogadores." })).toBeDefined()
    expect(isDisabled(save())).toBe(true)
    expect(reasonOfSave()).toBe("Faltam 3 jogadores.")
  })

  test("after a failed opening, drawing again is a way out too", async () => {
    const api = render({ game: drawn, preview: () => refusal(503, "session_busy", BUSY) })
    await screen.findByText(BUSY)
    api.handlers[PREVIEW] = () => Response.json(second)
    fireEvent.click(redraw())

    await waitFor(() => expect(namesIn("Time Amarelo")).toEqual(["Gil", "Ana", "Caio"]))
    expect(isDisabled(save())).toBe(false)
  })
})

describe("leaving", () => {
  test("asks first while the draw is not saved", async () => {
    await open()
    expect(closeTab()).toBe(true)
    fireEvent.click(button("Voltar"))
    expect(isAskingToLeave()).toBe(true)
    await answerLeaving("Continuar editando")
    expect(navigation.replace).not.toHaveBeenCalled()

    fireEvent.click(button("Voltar"))
    await answerLeaving("Sair")
    expect(navigation.replace).toHaveBeenCalledWith(GAME_PATH)
  })

  test("asks after a saved draw was changed, and not after it is back as it was", async () => {
    const api = await open({ game: drawn })
    api.handlers[PREVIEW] = () => Response.json(previewOf([[gil, bia], [hugo, caio, duda]], { queue: [enzo, ana] }))
    await move("Ana", "Fila")
    await waitFor(() => expect(news()).toContain("Ana foi"))
    expect(closeTab()).toBe(true)

    api.handlers[PREVIEW] = () => Response.json(first)
    await move("Ana", "Time Amarelo")
    await waitFor(() => expect(news()).toContain("Time Amarelo"))
    expect(closeTab()).toBe(false)
  })
})

describe("the other states", () => {
  test("says that it is drawing", async () => {
    render({ preview: () => later().response })

    await waitFor(() => expect(news()).toBe("Sorteando os times."))
    expect(screen.getAllByRole("status")).toHaveLength(1)
    expect(closeTab()).toBe(false)
  })

  test("RN-041: without enough people, says how many are missing", async () => {
    render({ preview: () => refusal(409, "not_enough_players", "Faltam 3 jogadores.") })

    expect(await screen.findByRole("heading", { level: 2, name: "Faltam 3 jogadores." })).toBeDefined()
    expect(screen.getByRole("link", { name: "Abrir o jogo" }).getAttribute("href")).toBe(GAME_PATH)
    expect(screen.queryByRole("button", { name: "Salvar times" })).toBeNull()
  })

  test("offers a new try when the first draw fails, with the reason", async () => {
    const api = render({ preview: () => refusal(503, "session_busy", BUSY) })
    expect(await screen.findByText(BUSY)).toBeDefined()
    api.handlers[PREVIEW] = () => Response.json(first)
    fireEvent.click(button("Tentar de novo"))

    expect(await screen.findByRole("heading", { name: "Time Amarelo" })).toBeDefined()
  })

  test.each([
    ["the first draw", undefined, "Sorteando os times.", "Times sorteados."],
    ["the saved teams", drawn, "Carregando os times.", "Times carregados."],
  ])("a new try of %s keeps the focus and tells how it goes", async (_, game, going, done) => {
    const api = render({ game, preview: () => refusal(503, "session_busy", BUSY) })
    await screen.findByText(BUSY)
    const { response, answer } = later()
    api.handlers[PREVIEW] = () => response
    button("Tentar de novo").focus()
    fireEvent.click(button("Tentar de novo"))

    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
    expect(news()).toBe(going)
    answer(Response.json(first))
    await waitFor(() => expect(news()).toBe(done))
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
  })

  test("the player is told who draws, and asks the API for nothing", async () => {
    const api = render({ role: "player" })

    expect(await screen.findByText("Só quem é admin ou moderador sorteia os times.")).toBeDefined()
    expect(api.writes()).toEqual([])
  })

  test.each([
    ["in_progress", LOCKED],
    ["canceled", "Este jogo foi cancelado."],
  ] as const)("a game that is %s has nothing to draw", async (status, title) => {
    const api = render({ game: { status } })

    expect(await screen.findByRole("heading", { level: 2, name: title })).toBeDefined()
    expect(api.writes()).toEqual([])
  })

  test("a game that is not of this group is not found", async () => {
    stubApi({ [`GET ${PATH}`]: () => refusal(404, "not_found", "Não encontramos.") })
    renderInGroup(<Page />, "admin")

    expect(await screen.findByText("Não encontramos esse jogo.")).toBeDefined()
  })
})
