import type { QueryClient } from "@tanstack/react-query"
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { GroupRole, SaveSetupRequest, Session, Setup } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { SESSION } from "../../../../../../../../features/group-shell/testing"
import { answerLeaving, closeTab, isAskingToLeave } from "../../../../../../../../features/navigation/test-support"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../../features/players/test-support"
import {
  changeAccess,
  identityOf,
  later,
  matchOf,
  sessionOf,
  sessionTeamsOf,
  SESSIONS_PATH,
  setupOf,
  signInAsMarta,
} from "../../../../../../../../features/sessions/test-support"
import { expectChangeNotice, signInOnAnotherTab } from "../../../../../../../../features/access/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "setup"],
}))
vi.mock("../../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const marcao = identityOf("Marcão", { position: "goalkeeper" })
const juninho = identityOf("Juninho", { position: "goalkeeper" })
const ana = identityOf("Ana")
const bia = identityOf("Bia")
const caio = identityOf("Caio")
const enzo = identityOf("Enzo")
const gil = identityOf("Gil")
const teams = sessionTeamsOf([ana, bia], [caio], [enzo])
const [yellow, red, black] = teams.map(({ id }) => id) as [string, string, string]
const firstMatch = { teamAId: yellow, teamBId: red }
const base = sessionOf({ status: "drawn", teams, queue: [gil] })
const PATH = `${SESSIONS_PATH}/${base.id}`
const GET = `GET ${PATH}`
const SAVE = `PUT ${PATH}/setup`
const GAME_PATH = `/g/${SLUG}/sessions/${base.id}`
const STARTED = "A 1ª partida já começou. O preparo está definido."

type Mode = Session["config"]["goalkeeperMode"]

function gameOf(setup: Partial<Setup> = {}, mode: Mode = "fixed", fields: Partial<Session> = {}): Session {
  return { ...base, config: { ...base.config, goalkeeperMode: mode }, setup: setupOf(setup), ...fields }
}

const available = { availableGoalkeepers: [marcao, juninho] }
const inGoal = (side: "a" | "b", player: typeof marcao) => ({
  slot: { side },
  player,
  replacement: null,
  isImprovised: false,
})
const bothIn = { goalkeepers: [inGoal("a", marcao), inGoal("b", juninho)], firstMatch }
const emptySide = (side: "a" | "b", fallbacks = {}) => ({
  slot: { side },
  fallbacks: {
    guestIds: [enzo.id],
    fieldPlayerIds: side === "a" ? [ana.id, bia.id] : [caio.id],
    replacementIds: [enzo.id, gil.id],
    ...fallbacks,
  },
})

/** What was brought to view: the DOM of the tests does not scroll. */
const scrolled: Element[] = []

beforeEach(() => {
  scrolled.length = 0
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this)
  }
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  navigation.slug = SLUG
  navigation.sessionId = base.id
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function render(game: Session, role: GroupRole = "admin") {
  const api = stubApi({ [GET]: () => Response.json(game) })
  const queryClient = renderInGroup(<Page />, role)
  return { ...api, queryClient }
}

async function open(game = gameOf(available), role?: GroupRole) {
  const api = render(game, role)
  await screen.findByRole("heading", { name: "Coletes de hoje" })
  return api
}

const button = (name: string | RegExp) => screen.getByRole("button", { name })
const isDisabled = (element: HTMLElement) =>
  element.hasAttribute("disabled") || element.getAttribute("aria-disabled") === "true"
const news = () => screen.getByRole("status", { name: "Andamento do preparo" }).textContent
const refusedFields = (fields: Record<string, string[]>) =>
  Response.json({ code: "validation_failed", message: "Dados inválidos.", details: { fields } }, { status: 400 })
/** What another device saved comes with the next read. */
const reread = (queryClient: QueryClient) => act(() => queryClient.invalidateQueries({ queryKey: ["groups", SLUG] }))
const save = () => button("Salvar preparo")
const teamRow = (team: string) => button(new RegExp(`^${team}\\s*Trocar$`))
const vestRows = () => screen.getAllByRole("button", { name: /Trocar$/ }).map(({ textContent }) => textContent)
const goal = (label: string) => screen.getByRole("combobox", { name: label })
const pills = (side: string) => within(screen.getByRole("group", { name: side })).getAllByRole("button")
const pillsOf = (side: string) =>
  pills(side).map((pill) => `${pill.textContent}${pill.getAttribute("aria-pressed") === "true" ? " *" : ""}`)
const tapTeam = (side: string, name: string) => fireEvent.click(pills(side).find((pill) => pill.textContent === name)!)
const bodyOf = (api: { writes: () => { body: unknown }[] }) => api.writes().at(-1)?.body as SaveSetupRequest

async function pickColor(team: string, color: string) {
  fireEvent.click(teamRow(team))
  const sheet = within(await screen.findByRole("dialog", { name: `Cor do ${team}` }))
  fireEvent.click(sheet.getByRole("button", { name: color }))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
}

async function optionsOf(label: string) {
  fireEvent.click(goal(label))
  return (await screen.findAllByRole("option")).map(({ textContent }) => textContent)
}

async function pickGoalkeeper(label: string, name: string) {
  await optionsOf(label)
  const option = screen.getByRole("option", { name })
  // Base UI only takes the click of a pointer that was over the option.
  fireEvent.pointerMove(option)
  fireEvent.mouseMove(option)
  fireEvent.click(option)
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull())
}

function chooseMatch() {
  tapTeam("Time A", "Time Amarelo")
  tapTeam("Time B", "Time Vermelho")
}

describe("CA2: the vests", () => {
  test("a team changes to a free color, takes its name, and only that one is sent", async () => {
    const api = await open()
    fireEvent.click(teamRow("Time Vermelho"))
    const sheet = within(await screen.findByRole("dialog", { name: "Cor do Time Vermelho" }))
    expect(isDisabled(sheet.getByRole("button", { name: "Preto Time Preto" }))).toBe(true)
    fireEvent.click(sheet.getByRole("button", { name: "Azul" }))

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(vestRows()).toEqual(["Time AmareloTrocar", "Time AzulTrocar", "Time PretoTrocar"])
    chooseMatchWith("Time Azul")
    api.handlers[SAVE] = () => Response.json(gameOf({ firstMatch }))
    fireEvent.click(save())
    await screen.findByText("Preparo salvo.")
    expect(bodyOf(api).vests).toEqual([{ teamId: red, name: "Azul", hex: "#2F6FD6", addToVenue: false }])
  })

  test("a color that another device took says whose it is, and keeps the other choices", async () => {
    const api = await open(gameOf(available, "none"))
    await pickColor("Time Vermelho", "Azul")
    chooseMatchWith("Time Azul")
    const taken = teams.map((team) =>
      team.id === black ? { ...team, name: "Time Azul", colorName: "Azul", colorHex: "#2F6FD6" } : team
    )
    api.handlers[SAVE] = () =>
      Response.json(
        { code: "vest_already_taken", message: "Essa cor já é do Time Azul.", details: { teamName: "Time Azul" } },
        { status: 409 }
      )
    api.handlers[GET] = () => Response.json(gameOf(available, "none", { teams: taken }))
    fireEvent.click(save())

    expect((await screen.findByRole("alert")).textContent).toBe("Essa cor já é do Time Azul.")
    await waitFor(() => expect(vestRows()).toEqual(["Time AmareloTrocar", "Time VermelhoTrocar", "Time AzulTrocar"]))
    expect(pillsOf("Time A")).toContain("Time Amarelo *")
    expect(pillsOf("Time B")).toContain("Time Vermelho *")
  })
})

describe("CA2: a color that is refused", () => {
  test("by the API: the text is on the row of the team, which gets the focus", async () => {
    const api = await open(gameOf({ firstMatch }, "none"))
    await pickColor("Time Vermelho", "Azul")
    api.handlers[SAVE] = () => refusedFields({ "vests.0.name": ["Essa cor não vale."] })
    fireEvent.click(save())

    expect((await screen.findByRole("alert")).textContent).toBe("Essa cor não vale.")
    const row = teamRow("Time Azul")
    expect(document.getElementById(row.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Essa cor não vale.")
    expect(document.activeElement).toBe(row)
    await pickColor("Time Azul", "Vermelho")
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("by the sheet: a name that only looks different of the one of another team", async () => {
    const named = teams.map((team) => (team.id === black ? { ...team, colorName: "Azul claro" } : team))
    await open(gameOf({}, "none", { teams: named }))
    fireEvent.click(teamRow("Time Amarelo"))
    const sheet = within(await screen.findByRole("dialog", { name: "Cor do Time Amarelo" }))
    fireEvent.click(sheet.getByRole("button", { name: "Adicionar cor à quadra" }))
    const form = within(await screen.findByRole("dialog", { name: "Adicionar cor à quadra" }))
    fireEvent.change(form.getByRole("textbox", { name: "Cor personalizada" }), { target: { value: "#AADDFF" } })
    fireEvent.change(form.getByRole("textbox", { name: "Nome da cor" }), { target: { value: "Azul  claro" } })
    fireEvent.click(form.getByRole("button", { name: "Adicionar cor à quadra" }))

    expect(form.getByRole("alert").textContent).toBe("Essa cor já é do Time Preto.")
  })

  test("closing the sheet gives the focus back to the row", async () => {
    await open()
    teamRow("Time Vermelho").focus()
    fireEvent.click(teamRow("Time Vermelho"))
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Fechar" }))

    await waitFor(() => expect(document.activeElement).toBe(teamRow("Time Vermelho")))
  })
})

function chooseMatchWith(teamB: string) {
  tapTeam("Time A", "Time Amarelo")
  tapTeam("Time B", teamB)
}

describe("CA3: a new color, by role", () => {
  test.each([
    ["owner", "Adicionar cor à quadra", true],
    ["admin", "Adicionar cor à quadra", true],
    ["moderator", "Usar outra cor", false],
  ] as const)("the %s: %s", async (role, label, addToVenue) => {
    const api = await open(gameOf(available, "none"), role)
    fireEvent.click(teamRow("Time Amarelo"))
    const sheet = within(await screen.findByRole("dialog", { name: "Cor do Time Amarelo" }))
    expect(sheet.queryByText("Vale só neste jogo.") !== null).toBe(!addToVenue)
    fireEvent.click(sheet.getByRole("button", { name: label }))
    const form = within(await screen.findByRole("dialog", { name: label }))
    fireEvent.change(form.getByRole("textbox", { name: "Cor personalizada" }), { target: { value: "#AADD00" } })
    fireEvent.change(form.getByRole("textbox", { name: "Nome da cor" }), { target: { value: "Lima" } })
    fireEvent.click(form.getByRole("button", { name: label }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

    expect(vestRows()[0]).toBe("Time LimaTrocar")
    tapTeam("Time A", "Time Lima")
    tapTeam("Time B", "Time Preto")
    api.handlers[SAVE] = () => Response.json(gameOf({ firstMatch }, "none"))
    fireEvent.click(save())
    await screen.findByText("Preparo salvo.")
    expect(bodyOf(api).vests).toEqual([{ teamId: yellow, name: "Lima", hex: "#AADD00", addToVenue }])
  })
})

describe("CA4: the goalkeepers, by strategy", () => {
  test("fixed: one per side, and nobody in two goals", async () => {
    const api = await open()
    expect(await optionsOf("Esquerdo")).toEqual(["Sem goleiro", "Juninho", "Marcão"])
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull())
    await pickGoalkeeper("Esquerdo", "Marcão")
    expect(goal("Esquerdo").textContent).toBe("Marcão")
    expect(goal("Esquerdo").closest(".grid-cols-2")).toBe(goal("Direito").closest(".grid-cols-2"))
    expect(await optionsOf("Direito")).toEqual(["Sem goleiro", "Juninho"])

    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull())
    chooseMatch()
    api.handlers[SAVE] = () => Response.json(gameOf(bothIn))
    fireEvent.click(save())
    await screen.findByText("Preparo salvo.")
    expect(bodyOf(api)).toEqual({ vests: [], goalkeepers: [{ slot: { side: "a" }, playerId: marcao.id }], firstMatch, matchFormat: "short" })
    expect(goal("Direito · Time Vermelho").textContent).toBe("Juninho")
  })

  test("one per team: every team, the one that waits too", async () => {
    await open(gameOf(available, "per_team"))

    expect(screen.getAllByRole("combobox").map((select) => select.textContent)).toEqual(Array(3).fill("Sem goleiro"))
    expect(goal("Time Preto").closest(".grid-cols-2")).toBeNull()
  })

  test("without goalkeepers there is no section", async () => {
    await open(gameOf({}, "none"))

    expect(screen.queryByRole("heading", { name: "Goleiros" })).toBeNull()
  })

  test("who was improvised shows with who takes the line, and is sent again", async () => {
    const improvised = { slot: { side: "a" as const }, player: ana, replacement: gil, isImprovised: true }
    const api = await open(gameOf({ goalkeepers: [improvised, inGoal("b", juninho)], firstMatch }))
    expect(goal("Esquerdo · Time Amarelo").textContent).toBe("Ana")
    expect(screen.getByText("Gil entra na linha.")).toBeDefined()
    api.handlers[SAVE] = () => refusal(503, "session_busy", "Tenta de novo.")
    fireEvent.click(save())

    await screen.findByText("Tenta de novo.")
    expect(bodyOf(api).goalkeepers[0]).toEqual({
      slot: { side: "a" },
      playerId: ana.id,
      replacementPlayerId: gil.id,
    })
  })

  test("a goalkeeper that the API refuses is told in the goal, which can be emptied", async () => {
    const api = await open(gameOf(bothIn))
    api.handlers[SAVE] = () =>
      Response.json(
        {
          code: "validation_failed",
          message: "Dados inválidos.",
          details: { fields: { "goalkeepers.1.playerId": ["Juninho não pode ir para este gol."] } },
        },
        { status: 400 }
      )
    fireEvent.click(save())

    expect((await screen.findByRole("alert")).textContent).toBe("Juninho não pode ir para este gol.")
    const side = goal("Direito · Time Vermelho")
    expect(side.getAttribute("aria-invalid")).toBe("true")
    expect(document.activeElement).toBe(side)
    await pickGoalkeeper("Direito · Time Vermelho", "Sem goleiro")
    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.getByRole("note").textContent).toBe("Time Vermelho está sem goleiro")
  })
})

describe("CA5: a team of the 1st match without a goalkeeper", () => {
  async function saveMissing(
    missingGoalkeepers: Setup["missingGoalkeepers"],
    mode: Mode = "fixed",
    role: GroupRole = "admin"
  ) {
    const api = await open(gameOf({ firstMatch, missingGoalkeepers }, mode), role)
    api.handlers[SAVE] = () => Response.json(gameOf({ firstMatch, missingGoalkeepers }, mode))
    save().focus()
    fireEvent.click(save())
    return api
  }
  const sheetOf = async (name: string) => within(await screen.findByRole("dialog", { name }))
  const YELLOW_EMPTY = "Time Amarelo está sem goleiro"

  test("playing anyway only closes the question", async () => {
    const api = await saveMissing([emptySide("a")])
    const sheet = await sheetOf(YELLOW_EMPTY)
    fireEvent.click(sheet.getByRole("button", { name: /^Jogar assim/ }))

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(api.writes()).toHaveLength(1)
    await waitFor(() => expect(document.activeElement).toBe(save()))
  })

  test("a guest comes from a team that waits, and is saved", async () => {
    const api = await saveMissing([emptySide("a")])
    fireEvent.click((await sheetOf(YELLOW_EMPTY)).getByRole("button", { name: /^Goleiro convidado/ }))
    const sheet = await sheetOf("Quem vai para o gol?")
    expect(sheet.getAllByRole("list").map((list) => list.textContent)).toEqual([expect.stringContaining("Enzo")])
    const guest = { slot: { side: "a" as const }, player: enzo, replacement: null, isImprovised: true }
    api.handlers[SAVE] = () => Response.json(gameOf({ firstMatch, goalkeepers: [guest] }))
    fireEvent.click(sheet.getByRole("button", { name: /Enzo/ }))

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(bodyOf(api).goalkeepers).toEqual([{ slot: { side: "a" }, playerId: enzo.id }])
    expect(goal("Esquerdo · Time Amarelo").textContent).toBe("Enzo")
  })

  test("a swap asks who goes to the goal and who takes the line", async () => {
    const api = await saveMissing([emptySide("a")])
    fireEvent.click((await sheetOf(YELLOW_EMPTY)).getByRole("button", { name: /^Troca/ }))
    const field = await sheetOf("Quem vai para o gol?")
    expect(field.queryByRole("button", { name: /Caio/ })).toBeNull()
    fireEvent.click(field.getByRole("button", { name: /Bia/ }))
    const line = await sheetOf("Quem entra na linha?")
    expect(line.getByRole("list", { name: "Na fila" }).textContent).toContain("Gil")
    api.handlers[SAVE] = () => refusal(503, "session_busy", "Tenta de novo.")
    fireEvent.click(line.getByRole("button", { name: /Gil/ }))

    expect((await line.findByRole("alert")).textContent).toBe("Tenta de novo.")
    expect(bodyOf(api).goalkeepers).toEqual([
      { slot: { side: "a" }, playerId: bia.id, replacementPlayerId: gil.id },
    ])
    api.handlers[SAVE] = () => Response.json(gameOf(bothIn))
    fireEvent.click(line.getByRole("button", { name: /Gil/ }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  test("the steps go back", async () => {
    await saveMissing([emptySide("a")])
    fireEvent.click((await sheetOf(YELLOW_EMPTY)).getByRole("button", { name: /^Troca/ }))
    fireEvent.click((await sheetOf("Quem vai para o gol?")).getByRole("button", { name: /Ana/ }))
    fireEvent.click((await sheetOf("Quem entra na linha?")).getByRole("button", { name: "Voltar" }))
    fireEvent.click((await sheetOf("Quem vai para o gol?")).getByRole("button", { name: "Voltar" }))

    expect(await sheetOf(YELLOW_EMPTY)).toBeDefined()
  })

  test("offers only what somebody can do", async () => {
    await saveMissing([emptySide("a", { guestIds: [], fieldPlayerIds: [], replacementIds: [] })])
    const sheet = await sheetOf(YELLOW_EMPTY)

    expect(sheet.getAllByRole("button").map(({ textContent }) => textContent)).toEqual([
      "Jogar assimNinguém fica registrado no gol.",
      "Fechar",
    ])
  })

  test("with both teams without one, asks about one at a time", async () => {
    await saveMissing([emptySide("b"), emptySide("a")])
    fireEvent.click((await sheetOf(YELLOW_EMPTY)).getByRole("button", { name: /^Jogar assim/ }))
    fireEvent.click(
      (await sheetOf("Time Vermelho está sem goleiro")).getByRole("button", { name: /^Jogar assim/ })
    )

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  test("a team that waits does not open the question", async () => {
    await saveMissing([{ slot: { teamId: black }, fallbacks: emptySide("a").fallbacks }], "per_team")
    await screen.findByText("Preparo salvo.")

    expect(screen.queryByRole("dialog")).toBeNull()
  })

  test("a moderator is asked too", async () => {
    await saveMissing([emptySide("a")], "fixed", "moderator")

    expect((await sheetOf(YELLOW_EMPTY)).getByRole("button", { name: /^Troca/ })).toBeDefined()
  })

  test("with a goalkeeper per team, the goal is the one of the team", async () => {
    const api = await saveMissing([{ slot: { teamId: red }, fallbacks: emptySide("b").fallbacks }], "per_team")
    fireEvent.click((await sheetOf("Time Vermelho está sem goleiro")).getByRole("button", { name: /^Goleiro convidado/ }))
    fireEvent.click((await sheetOf("Quem vai para o gol?")).getByRole("button", { name: /Enzo/ }))

    await waitFor(() => expect(api.writes()).toHaveLength(2))
    expect(bodyOf(api).goalkeepers).toEqual([{ slot: { teamId: red }, playerId: enzo.id }])
  })

  test("filling the first goal leads to the second, and the focus follows each step", async () => {
    const api = await saveMissing([emptySide("a"), emptySide("b", { guestIds: [] })])
    const focusOn = (name: string) =>
      waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name })))
    const tap = async (name: string, action: RegExp) => {
      const row = (await sheetOf(name)).getByRole("button", { name: action })
      row.focus()
      fireEvent.click(row)
    }
    await tap(YELLOW_EMPTY, /^Goleiro convidado/)
    await focusOn("Quem vai para o gol?")
    await tap("Quem vai para o gol?", /^Voltar/)
    await focusOn(YELLOW_EMPTY)
    await tap(YELLOW_EMPTY, /^Goleiro convidado/)
    const guest = { slot: { side: "a" as const }, player: enzo, replacement: null, isImprovised: true }
    const half = { firstMatch, goalkeepers: [guest], missingGoalkeepers: [emptySide("b", { guestIds: [] })] }
    api.handlers[SAVE] = () => {
      api.handlers[GET] = () => Response.json(gameOf(half))
      return Response.json(gameOf(half))
    }
    await tap("Quem vai para o gol?", /Enzo/)
    await focusOn("Time Vermelho está sem goleiro")
    await tap("Time Vermelho está sem goleiro", /^Troca/)
    await tap("Quem vai para o gol?", /Caio/)
    await tap("Quem entra na linha?", /Gil/)

    await waitFor(() => expect(api.writes()).toHaveLength(3))
    expect(bodyOf(api).goalkeepers).toEqual([
      { slot: { side: "a" }, playerId: enzo.id },
      { slot: { side: "b" }, playerId: caio.id, replacementPlayerId: gil.id },
    ])
  })

  test("a goal filled and emptied again on another device does not bring the question back", async () => {
    const api = await saveMissing([emptySide("a")])
    await sheetOf(YELLOW_EMPTY)
    api.handlers[GET] = () => Response.json(gameOf(bothIn))
    await reread(api.queryClient)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    api.handlers[GET] = () => Response.json(gameOf({ firstMatch, missingGoalkeepers: [emptySide("a")] }))
    await reread(api.queryClient)

    await waitFor(() => expect(goal("Direito · Time Vermelho").textContent).toBe("Sem goleiro"))
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  test("a goal filled before the question shows is not asked about after the next choice", async () => {
    const api = await open(gameOf({ firstMatch }))
    const filled = gameOf(bothIn)
    // Another device saves between the answer of the API and the screen.
    const stop = api.queryClient.getMutationCache().subscribe(({ mutation }) => {
      if (mutation?.state.status === "success" && api.writes().length > 0) {
        stop()
        api.queryClient.setQueryData(["groups", SLUG, "sessions", "detail", base.id], filled)
      }
    })
    api.handlers[SAVE] = () => Response.json(gameOf({ firstMatch, missingGoalkeepers: [emptySide("a")] }))
    fireEvent.click(save())
    await screen.findByText("Preparo salvo.")
    await waitFor(() => expect(goal("Direito · Time Vermelho").textContent).toBe("Juninho"))
    await pickGoalkeeper("Esquerdo · Time Amarelo", "Sem goleiro")
    api.handlers[GET] = () => Response.json(gameOf({ firstMatch, missingGoalkeepers: [emptySide("a")] }))
    await reread(api.queryClient)

    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Direito · Time Vermelho", hidden: true }).textContent).toBe(
        "Sem goleiro"
      )
    )
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  test("a second tap while the sheet leaves does not ask again, nor saves", async () => {
    const api = await saveMissing([emptySide("a"), emptySide("b")])
    fireEvent.click((await sheetOf(YELLOW_EMPTY)).getByRole("button", { name: /^Jogar assim/ }))
    const last = (await sheetOf("Time Vermelho está sem goleiro")).getByRole("button", { name: /^Jogar assim/ })
    // The sheet stays on the page until its animations end.
    const animations = vi.fn(() => [{ finished: new Promise(() => {}), pending: false, playState: "running" }])
    Object.defineProperty(HTMLElement.prototype, "getAnimations", { configurable: true, value: animations })
    try {
      fireEvent.click(last)
      expect(last.isConnected).toBe(true)
      fireEvent.click(last)
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)))

      expect(document.querySelector('[data-slot="sheet-content"][data-open]')).toBeNull()
      expect(document.body.textContent).not.toContain(YELLOW_EMPTY)
      expect(api.writes()).toHaveLength(1)
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, "getAnimations")
    }
  })

  test("CA6: calling a goalkeeper is offered nowhere", async () => {
    await saveMissing([emptySide("a")])
    await sheetOf(YELLOW_EMPTY)

    expect(document.body.textContent).not.toMatch(/chamar goleiro/i)
  })
})

describe("CA7: the teams of the 1st match", () => {
  test("nothing is chosen before the person does, and the chosen one leaves the other side", async () => {
    await open()
    expect(pillsOf("Time A")).toEqual(["Time Amarelo", "Time Vermelho", "Time Preto"])
    chooseMatch()

    expect(pillsOf("Time A")).toEqual(["Time Amarelo *", "Time Preto"])
    expect(pillsOf("Time B")).toEqual(["Time Vermelho *", "Time Preto"])
    expect(screen.getByRole("list", { name: "Times que esperam" }).textContent).toBe("Time PretoAguardando")
  })

  const MATCH_REQUIRED = "Escolha os times da 1ª partida."
  const describedBy = (element: HTMLElement) =>
    document.getElementById(element.getAttribute("aria-describedby") ?? "")?.textContent

  /** The error is on this side only, tied to what has the focus, and both come to view together. */
  async function expectErrorOn(side: string, text: string) {
    const other = side === "Time A" ? "Time B" : "Time A"
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe(text)
    const [first] = pills(side)
    expect(document.activeElement).toBe(first)
    expect(describedBy(first!)).toBe(text)
    expect(pills(other)[0]!.hasAttribute("aria-describedby")).toBe(false)
    const shown = scrolled.at(-1)
    expect(shown?.contains(alert)).toBe(true)
    expect(shown?.contains(first!)).toBe(true)
    expect(shown?.contains(pills(other)[0]!)).toBe(false)
  }

  test.each([
    ["any team", null, "Time A"],
    ["the Time B", "Time A", "Time B"],
    ["the Time A", "Time B", "Time A"],
  ])("without %s, says so on the first side that misses one, and sends nothing", async (_, chosen, side) => {
    const api = await open()
    if (chosen) tapTeam(chosen, "Time Amarelo")
    fireEvent.click(save())

    await expectErrorOn(side, MATCH_REQUIRED)
    expect(api.writes()).toEqual([])
  })

  test("the error goes to the side that is still missing at the next try, and leaves with the choice", async () => {
    await open()
    fireEvent.click(save())
    await expectErrorOn("Time A", MATCH_REQUIRED)
    tapTeam("Time A", "Time Amarelo")
    expect(screen.queryByRole("alert")).toBeNull()
    fireEvent.click(save())

    await expectErrorOn("Time B", MATCH_REQUIRED)
  })

  test.each([
    ["teamAId", "Time A"],
    ["teamBId", "Time B"],
  ])("a %s that the API refuses is told on its side", async (field, side) => {
    const api = await open(gameOf({ firstMatch }, "none"))
    api.handlers[SAVE] = () => refusedFields({ [`firstMatch.${field}`]: ["Esse time não pode jogar."] })
    fireEvent.click(save())

    await expectErrorOn(side, "Esse time não pode jogar.")
  })

  test("trading the teams trades the goalkeepers of the sides", async () => {
    await open(gameOf(bothIn))
    expect(goal("Esquerdo · Time Amarelo").textContent).toBe("Marcão")
    tapTeam("Time A", "Time Amarelo")
    tapTeam("Time B", "Time Amarelo")
    tapTeam("Time A", "Time Vermelho")

    expect(goal("Esquerdo · Time Vermelho").textContent).toBe("Juninho")
    expect(goal("Direito · Time Amarelo").textContent).toBe("Marcão")
    expect(news()).toBe("Time Vermelho saiu das opções do Time B. Os goleiros trocaram de lado com os times.")
  })

  describe("with somebody improvised already saved", () => {
    const swapped = { slot: { side: "a" as const }, player: ana, replacement: gil, isImprovised: true }
    const improvised = { goalkeepers: [swapped, inGoal("b", juninho)], firstMatch }

    test("another team empties the goal, says so, and the ways out come after it is saved", async () => {
      const api = await open(gameOf(improvised))
      tapTeam("Time A", "Time Preto")
      expect(goal("Esquerdo · Time Preto").textContent).toBe("Sem goleiro")
      expect(news()).toBe("Time Preto saiu das opções do Time B. Time Preto ficou sem goleiro.")
      const match = { teamAId: black, teamBId: red }
      const missing = { slot: { side: "a" as const }, fallbacks: { ...emptySide("a").fallbacks, guestIds: [ana.id] } }
      api.handlers[SAVE] = () =>
        Response.json(gameOf({ goalkeepers: [inGoal("b", juninho)], firstMatch: match, missingGoalkeepers: [missing] }))
      fireEvent.click(save())

      expect(await screen.findByRole("dialog", { name: "Time Preto está sem goleiro" })).toBeDefined()
      expect(bodyOf(api)).toEqual({
        vests: [],
        goalkeepers: [{ slot: { side: "b" }, playerId: juninho.id }],
        firstMatch: match,
        matchFormat: "short",
      })
    })

    test("saved by another device for the match that was changed here, is not in the goal nor sent", async () => {
      const api = await open(gameOf({ goalkeepers: [inGoal("b", juninho)], firstMatch }))
      tapTeam("Time A", "Time Preto")
      api.handlers[GET] = () => Response.json(gameOf(improvised, "fixed", { venue: { ...base.venue, name: "Arena nova" } }))
      await reread(api.queryClient)
      await screen.findByText("Arena nova")
      expect(goal("Esquerdo · Time Preto").textContent).toBe("Sem goleiro")
      api.handlers[SAVE] = () => Response.json(gameOf(bothIn))
      fireEvent.click(save())
      await screen.findByText("Preparo salvo.")

      expect(bodyOf(api).goalkeepers).toEqual([{ slot: { side: "b" }, playerId: juninho.id }])
    })

    test("trading the teams takes them along, with who takes the line", async () => {
      const api = await open(gameOf(improvised))
      tapTeam("Time A", "Time Amarelo")
      tapTeam("Time B", "Time Amarelo")
      tapTeam("Time A", "Time Vermelho")
      expect(goal("Direito · Time Amarelo").textContent).toBe("Ana")
      api.handlers[SAVE] = () => Response.json(gameOf(improvised))
      fireEvent.click(save())

      await screen.findByText("Preparo salvo.")
      expect(bodyOf(api).goalkeepers).toEqual([
        { slot: { side: "a" }, playerId: juninho.id },
        { slot: { side: "b" }, playerId: ana.id, replacementPlayerId: gil.id },
      ])
    })
  })

  test("the note about what starting locks is always there", async () => {
    await open()

    expect(screen.getByText("A cor e os goleiros travam quando a partida começar.")).toBeDefined()
  })
})

describe("UC-11: starting the 1st match", () => {
  const START = `POST ${PATH}/matches`
  const match = matchOf()
  const MATCH_PATH = `${GAME_PATH}/matches/${match.id}`
  const openMatch = {
    id: match.id,
    number: 1,
    status: "in_progress" as const,
    ...firstMatch,
    advancingTeamId: null,
    score: { a: 0, b: 0 },
  }
  const started = gameOf({}, "fixed", { status: "in_progress", setup: null, matches: [openMatch] })
  const start = () => button("Começar a partida")
  const routes = (api: { writes: () => { route: string }[] }) => api.writes().map(({ route }) => route)
  const sheetOf = async (name: string) => within(await screen.findByRole("dialog", { name }))
  const YELLOW_EMPTY = "Time Amarelo está sem goleiro"

  function takesStart(api: { handlers: Record<string, unknown> }) {
    api.handlers[START] = () => {
      api.handlers[GET] = () => Response.json(started)
      return Response.json(match, { status: 201 })
    }
  }
  const leadsToTheMatch = () => waitFor(() => expect(navigation.replace.mock.calls).toEqual([[MATCH_PATH]]))

  test("a saved setup starts at once, only one time, and leads to the match", async () => {
    const api = await open(gameOf(bothIn))
    takesStart(api)
    fireEvent.click(start())
    fireEvent.click(start())

    await leadsToTheMatch()
    expect(api.writes()).toEqual([{ route: START, body: firstMatch }])
  })

  test("what was not saved yet is saved before", async () => {
    const api = await open(gameOf(available, "none"))
    chooseMatch()
    api.handlers[SAVE] = () => Response.json(gameOf({ firstMatch }, "none"))
    takesStart(api)
    fireEvent.click(start())

    await leadsToTheMatch()
    expect(routes(api)).toEqual([SAVE, START])
  })

  test("without the two teams, says what is missing and sends nothing", async () => {
    const api = await open(gameOf({}, "none"))
    fireEvent.click(start())

    expect((await screen.findAllByRole("alert")).length).toBeGreaterThan(0)
    expect(api.writes()).toEqual([])
  })

  test("a setup that is refused does not start", async () => {
    const api = await open(gameOf(available, "none"))
    chooseMatch()
    api.handlers[SAVE] = () => refusedFields({ "firstMatch.teamAId": ["Time inválido."] })
    fireEvent.click(start())

    expect((await screen.findByRole("alert")).textContent).toBe("Time inválido.")
    expect(routes(api)).toEqual([SAVE])
  })

  test("saved but not started: says why, and the next try only starts", async () => {
    const api = await open(gameOf(available, "none"))
    chooseMatch()
    const saved = gameOf({ firstMatch }, "none")
    api.handlers[SAVE] = () => {
      api.handlers[GET] = () => Response.json(saved)
      return Response.json(saved)
    }
    api.handlers[START] = () => refusal(409, "empty_team", "O Time Preto está sem jogadores.")
    fireEvent.click(start())

    expect((await screen.findByRole("alert")).textContent).toBe("O Time Preto está sem jogadores.")
    expect(closeTab()).toBe(false)
    expect(pillsOf("Time A")).toContain("Time Amarelo *")
    takesStart(api)
    fireEvent.click(start())
    await leadsToTheMatch()
    expect(routes(api)).toEqual([SAVE, START, START])
  })

  test("asks about each empty goal before, and playing anyway starts", async () => {
    const api = await open(gameOf({ firstMatch, missingGoalkeepers: [emptySide("a"), emptySide("b")] }))
    takesStart(api)
    fireEvent.click(start())
    fireEvent.click((await sheetOf(YELLOW_EMPTY)).getByRole("button", { name: /^Jogar assim/ }))
    const second = await sheetOf("Time Vermelho está sem goleiro")
    expect(api.writes()).toEqual([])
    fireEvent.click(second.getByRole("button", { name: /^Jogar assim/ }))

    await leadsToTheMatch()
    expect(routes(api)).toEqual([START])
  })

  test("with somebody in the last empty goal, saves and starts", async () => {
    const api = await open(gameOf({ firstMatch, missingGoalkeepers: [emptySide("a")] }))
    api.handlers[SAVE] = () => Response.json(gameOf(bothIn))
    takesStart(api)
    fireEvent.click(start())
    fireEvent.click((await sheetOf(YELLOW_EMPTY)).getByRole("button", { name: /^Goleiro convidado/ }))
    fireEvent.click((await sheetOf("Quem vai para o gol?")).getByRole("button", { name: /Enzo/ }))

    await leadsToTheMatch()
    expect(routes(api)).toEqual([SAVE, START])
  })

  test("closing the question starts nothing", async () => {
    const api = await open(gameOf({ firstMatch, missingGoalkeepers: [emptySide("a"), emptySide("b")] }))
    fireEvent.click(start())
    fireEvent.click((await sheetOf(YELLOW_EMPTY)).getByRole("button", { name: "Fechar" }))

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(api.writes()).toEqual([])
  })

  test("playing anyway after only saving does not start", async () => {
    const empty = gameOf({ firstMatch, missingGoalkeepers: [emptySide("a")] })
    const api = await open(empty)
    fireEvent.click(start())
    fireEvent.click((await sheetOf(YELLOW_EMPTY)).getByRole("button", { name: "Fechar" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    api.handlers[SAVE] = () => Response.json(empty)
    fireEvent.click(save())
    fireEvent.click((await sheetOf(YELLOW_EMPTY)).getByRole("button", { name: /^Jogar assim/ }))

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(routes(api)).toEqual([SAVE])
  })

  test.each([
    ["is refused", () => refusal(409, "match_in_progress", "Já tem uma partida rolando.")],
    ["got lost", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("when the answer %s but there is a match, leads to it", async (_, answer) => {
    const api = await open(gameOf(bothIn))
    api.handlers[START] = () => {
      api.handlers[GET] = () => Response.json(started)
      return answer()
    }
    fireEvent.click(start())

    await leadsToTheMatch()
  })

  test("a second tap while the game is read again changes nothing", async () => {
    const api = await open(gameOf(bothIn))
    const { response, answer } = later()
    const readsBefore = api.reads().length
    api.handlers[GET] = () => response
    fireEvent.click(start())
    await waitFor(() => expect(start().getAttribute("aria-busy")).toBe("true"))
    fireEvent.click(start())
    fireEvent.click(save())
    expect(api.reads()).toHaveLength(readsBefore + 1)
    takesStart(api)
    answer(Response.json(gameOf(bothIn)))

    await leadsToTheMatch()
    expect(api.writes()).toEqual([{ route: START, body: firstMatch }])
  })

  test("a goalkeeper who gave up meanwhile is asked about before starting", async () => {
    const api = await open(gameOf(bothIn))
    api.handlers[GET] = () => Response.json(gameOf({ firstMatch, missingGoalkeepers: [emptySide("a")] }))
    takesStart(api)
    fireEvent.click(start())
    const sheet = await sheetOf(YELLOW_EMPTY)
    expect(api.writes()).toEqual([])
    fireEvent.click(sheet.getByRole("button", { name: /^Jogar assim/ }))

    await leadsToTheMatch()
  })

  test("one who gave up while the question was open is asked about too", async () => {
    const api = await open(gameOf({ firstMatch, missingGoalkeepers: [emptySide("a")] }))
    fireEvent.click(start())
    const sheet = await sheetOf(YELLOW_EMPTY)
    api.handlers[GET] = () => Response.json(gameOf({ firstMatch, missingGoalkeepers: [emptySide("a"), emptySide("b")] }))
    fireEvent.click(sheet.getByRole("button", { name: /^Jogar assim/ }))

    expect(await sheetOf("Time Vermelho está sem goleiro")).toBeDefined()
    expect(api.writes()).toEqual([])
  })

  test("a game that cannot be read again does not start, and says why", async () => {
    const api = await open(gameOf(bothIn))
    api.handlers[GET] = () => Promise.reject(new TypeError("Failed to fetch"))
    start().focus()
    fireEvent.click(start())

    expect((await screen.findByRole("alert", {}, { timeout: 3000 })).textContent).toMatch(/Sem conexão/)
    expect(api.writes()).toEqual([])
    expect(isDisabled(start())).toBe(false)
  })

  const drawnAgain = teams.map((team, index) => ({
    ...team,
    id: `55555555-5555-4555-8555-${String(index + 1).padStart(12, "0")}`,
  }))
  test.each([
    ["drew again", gameOf({}, "none", { teams: drawnAgain })],
    ["chose other teams for the match", gameOf({ firstMatch: { teamAId: yellow, teamBId: black } }, "none")],
  ])("when another device %s, says it and starts nothing", async (_, changed) => {
    const api = await open(gameOf({ firstMatch }, "none"))
    api.handlers[GET] = () => Response.json(changed)
    fireEvent.click(start())

    expect((await screen.findByRole("alert")).textContent).toBe("Os times mudaram. Confira o preparo e salve de novo.")
    expect(api.writes()).toEqual([])
    fireEvent.click(pills("Time A")[1]!)
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("when another device started meanwhile, leads to that match without sending anything", async () => {
    const api = await open(gameOf(bothIn))
    api.handlers[GET] = () => Response.json(started)
    fireEvent.click(start())

    await leadsToTheMatch()
    expect(api.writes()).toEqual([])
  })

  test("opened after another device started, leads to the match", async () => {
    render(started)

    await leadsToTheMatch()
  })
})

describe("another device", () => {
  test.each([
    ["started the match", "goalkeepers_locked", "in_progress", STARTED],
    ["reopened the attendance", "invalid_transition", "preparing", "Sorteie os times antes de preparar a 1ª partida."],
  ] as const)("%s", async (_, code, status, title) => {
    const api = await open(gameOf(bothIn))
    api.handlers[SAVE] = () => refusal(409, code, "Não dá mais.")
    api.handlers[GET] = () => Response.json({ ...gameOf(), status, setup: null })
    save().focus()
    fireEvent.click(save())

    expect(await screen.findByRole("heading", { level: 2, name: title })).toBeDefined()
    expect(screen.getByRole("link", { name: "Abrir o jogo" }).getAttribute("href")).toBe(GAME_PATH)
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
    expect(closeTab()).toBe(false)
  })

  test("drew again with something chosen here: says it, until the next choice", async () => {
    const api = await open(gameOf({}, "none"))
    chooseMatch()
    const others = teams.map((team, index) => ({
      ...team,
      id: `66666666-6666-4666-8666-${String(index + 1).padStart(12, "0")}`,
    }))
    api.handlers[GET] = () => Response.json(gameOf({}, "none", { teams: others }))
    await reread(api.queryClient)

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Os times mudaram. Confira o preparo e salve de novo."
    )
    expect(pillsOf("Time A")).toEqual(["Time Amarelo", "Time Vermelho", "Time Preto"])
    chooseMatch()
    expect(screen.queryByRole("alert")).toBeNull()
    expect(api.writes()).toEqual([])
  })

  test("saved other teams: says it, and shows them", async () => {
    const api = await open(gameOf({}, "none"))
    chooseMatch()
    const others = teams.map((team, index) => ({
      ...team,
      id: `55555555-5555-4555-8555-${String(index + 1).padStart(12, "0")}`,
    }))
    api.handlers[SAVE] = () =>
      Response.json(
        {
          code: "validation_failed",
          message: "Dados inválidos.",
          details: { fields: { "firstMatch.teamAId": ["Time inválido."] } },
        },
        { status: 400 }
      )
    api.handlers[GET] = () => Response.json(gameOf({}, "none", { teams: others }))
    fireEvent.click(save())

    expect(await screen.findByText("Os times mudaram. Confira o preparo e salve de novo.")).toBeDefined()
    expect(pillsOf("Time A")).toEqual(["Time Amarelo", "Time Vermelho", "Time Preto"])
    expect(screen.queryByText("Time inválido.")).toBeNull()
  })
})

describe("saving and leaving", () => {
  test("asks before losing a change, and not after it is saved", async () => {
    const api = await open(gameOf(available, "none"))
    expect(closeTab()).toBe(false)
    chooseMatch()
    expect(closeTab()).toBe(true)
    fireEvent.click(button("Voltar"))
    expect(isAskingToLeave()).toBe(true)
    await answerLeaving("Continuar editando")

    api.handlers[SAVE] = () => Response.json(gameOf({ firstMatch }, "none"))
    fireEvent.click(save())
    await screen.findByText("Preparo salvo.")
    await waitFor(() => expect(closeTab()).toBe(false))
  })

  test("an answer that got lost after the API saved: saving again ends well", async () => {
    const api = await open(gameOf(available, "none"))
    await pickColor("Time Vermelho", "Azul")
    chooseMatchWith("Time Azul")
    const saved = teams.map((team) =>
      team.id === red ? { ...team, name: "Time Azul", colorName: "Azul", colorHex: "#2F6FD6" } : team
    )
    api.handlers[SAVE] = () => Promise.reject(new TypeError("Failed to fetch"))
    api.handlers[GET] = () => Response.json(gameOf({ firstMatch }, "none", { teams: saved }))
    fireEvent.click(save())
    await screen.findByRole("alert")
    await waitFor(() => expect(closeTab()).toBe(false))
    api.handlers[SAVE] = () => Response.json(gameOf({ firstMatch }, "none", { teams: saved }))
    fireEvent.click(save())

    await screen.findByText("Preparo salvo.")
    expect(bodyOf(api)).toEqual({ vests: [], goalkeepers: [], firstMatch, matchFormat: "short" })
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("while it is sent, nothing else changes", async () => {
    const api = await open(gameOf(bothIn))
    api.handlers[SAVE] = () => later().response
    fireEvent.click(save())
    fireEvent.click(save())
    await waitFor(() => expect(save().getAttribute("aria-busy")).toBe("true"))
    tapTeam("Time A", "Time Amarelo")
    fireEvent.click(teamRow("Time Amarelo"))

    expect(pillsOf("Time A")).toContain("Time Amarelo *")
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(api.writes()).toHaveLength(1)
  })

  test("a failure without a field keeps the choices", async () => {
    const api = await open(gameOf(available, "none"))
    chooseMatch()
    api.handlers[SAVE] = () => Promise.reject(new TypeError("Failed to fetch"))
    fireEvent.click(save())

    expect((await screen.findByRole("alert")).textContent).toMatch(/Sem conexão/)
    expect(pillsOf("Time A")).toContain("Time Amarelo *")
  })
})

describe("who is reading", () => {
  test("the player is told who prepares, and the API is asked nothing", async () => {
    const api = render(gameOf(), "player")

    expect(await screen.findByText("Só quem é admin ou moderador prepara a partida.")).toBeDefined()
    expect(api.writes()).toEqual([])
  })

  const changeRole = (queryClient: QueryClient, role: GroupRole) =>
    changeAccess(queryClient, (access) => ({ ...access, groups: access.groups.map((group) => ({ ...group, role })) }))

  test("the admin who became a moderator keeps what was chosen, and the color is for this game only", async () => {
    const api = await open(gameOf(available))
    fireEvent.click(teamRow("Time Amarelo"))
    const sheet = within(await screen.findByRole("dialog", { name: "Cor do Time Amarelo" }))
    fireEvent.click(sheet.getByRole("button", { name: "Adicionar cor à quadra" }))
    const form = within(await screen.findByRole("dialog", { name: "Adicionar cor à quadra" }))
    fireEvent.change(form.getByRole("textbox", { name: "Cor personalizada" }), { target: { value: "#AADD00" } })
    fireEvent.change(form.getByRole("textbox", { name: "Nome da cor" }), { target: { value: "Lima" } })
    fireEvent.click(form.getByRole("button", { name: "Adicionar cor à quadra" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await pickGoalkeeper("Esquerdo", "Marcão")
    tapTeam("Time A", "Time Lima")
    tapTeam("Time B", "Time Vermelho")
    api.handlers[SAVE] = () => refusal(403, "forbidden", "Você não pode fazer isso.")
    save().focus()
    fireEvent.click(save())
    await screen.findByRole("alert")
    expect(bodyOf(api).vests[0]?.addToVenue).toBe(true)
    await changeRole(api.queryClient, "moderator")

    expect(screen.getByRole("alert").textContent).toBe("Você não pode fazer isso.")
    expect(document.activeElement).toBe(save())
    expect(goal("Esquerdo · Time Lima").textContent).toBe("Marcão")
    fireEvent.click(teamRow("Time Vermelho"))
    const moderatorSheet = within(await screen.findByRole("dialog", { name: "Cor do Time Vermelho" }))
    expect(moderatorSheet.getByRole("button", { name: "Usar outra cor" })).toBeDefined()
    fireEvent.click(moderatorSheet.getByRole("button", { name: "Fechar" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    api.handlers[SAVE] = () => Response.json(gameOf(bothIn))
    fireEvent.click(save())
    await screen.findByText("Preparo salvo.")
    expect(bodyOf(api)).toEqual({
      vests: [{ teamId: yellow, name: "Lima", hex: "#AADD00", addToVenue: false }],
      goalkeepers: [{ slot: { side: "a" }, playerId: marcao.id }],
      firstMatch,
      matchFormat: "short",
    })
  })

  test.each([
    ["who no longer operates the game", (client: QueryClient) => changeRole(client, "player")],
    ["another account", signInAsMarta],
  ])("what was chosen is not kept for %s", async (_, change) => {
    const { queryClient } = await open(gameOf(available, "none"))
    await pickColor("Time Vermelho", "Azul")
    await change(queryClient)
    await changeRole(queryClient, "admin")

    await waitFor(() => expect(vestRows()).toContain("Time VermelhoTrocar"))
    expect(closeTab()).toBe(false)
  })

  test("saves nothing when somebody else signed in on another tab", async () => {
    const api = await open(gameOf(bothIn))
    await signInOnAnotherTab({ ...api, ...auth })
    fireEvent.click(save())

    await expectChangeNotice("O preparo não foi salvo.")
    expect(api.writes()).toEqual([])
  })

  test("starts nothing when somebody else signed in on another tab", async () => {
    const api = await open(gameOf(bothIn))
    await signInOnAnotherTab({ ...api, ...auth })
    fireEvent.click(button(/^Começar/))

    await expectChangeNotice("A partida não começou.")
    expect(api.writes()).toEqual([])
  })

  test("starts nothing when who signed in is not in the group, which the API does not show them", async () => {
    const api = await open(gameOf(bothIn))
    await signInOnAnotherTab({ ...api, ...auth })
    api.handlers["GET /groups"] = () => Response.json({ groups: [] })
    api.handlers[GET] = () => refusal(404, "not_found", "Não encontramos.")
    fireEvent.click(button(/^Começar/))

    await expectChangeNotice("A partida não começou.")
    expect(api.writes()).toEqual([])
  })

  test("starting with the session over says so, and stays", async () => {
    const api = await open(gameOf(bothIn))
    const readsBefore = api.reads().length
    auth.getSession.mockResolvedValue({ data: null, error: null })
    fireEvent.click(button(/^Começar/))

    expect((await screen.findByRole("alert")).textContent).toMatch(/^Sua sessão acabou\./)
    expect(api.reads()).toHaveLength(readsBefore)
    expect(api.writes()).toEqual([])
  })

  test("what one person saved is not stored for the next one", async () => {
    const { queryClient, handlers, writes } = await open(gameOf(bothIn))
    const { response, answer } = later()
    handlers[SAVE] = () => response
    fireEvent.click(save())
    await waitFor(() => expect(writes()).toHaveLength(1))
    auth.getSession.mockResolvedValue({
      data: { ...SESSION, user: { ...SESSION.user, id: "u2", email: "marta@email.com" } },
      error: null,
    })
    await signInAsMarta(queryClient)
    answer(Response.json(gameOf({ firstMatch: { teamAId: black, teamBId: red } })))
    await waitFor(() => expect(queryClient.isMutating()).toBe(0))

    const kept = queryClient.getQueryData<Session>(["groups", SLUG, "sessions", "detail", base.id])
    expect(kept?.setup?.firstMatch).not.toEqual({ teamAId: black, teamBId: red })
  })
})

describe("the other states", () => {
  test.each([
    ["preparing", "Sorteie os times antes de preparar a 1ª partida."],
    ["in_progress", STARTED],
    ["canceled", "Este jogo foi cancelado."],
  ] as const)("a game that is %s", async (status, title) => {
    render({ ...gameOf(), status, setup: null })

    expect(await screen.findByRole("heading", { level: 2, name: title })).toBeDefined()
    expect(screen.queryByRole("button", { name: "Salvar preparo" })).toBeNull()
  })

  test("a game that cannot be read offers a new try", async () => {
    const api = stubApi({ [GET]: () => refusal(403, "forbidden", "Você não pode fazer isso.") })
    renderInGroup(<Page />, "admin")
    const retry = await screen.findByRole("button", { name: "Tentar de novo" })
    api.handlers[GET] = () => Response.json(gameOf())
    fireEvent.click(retry)

    expect(await screen.findByRole("heading", { name: "Coletes de hoje" })).toBeDefined()
  })

  test("a game that is not of this group is not found", async () => {
    stubApi({ [GET]: () => refusal(404, "not_found", "Não encontramos.") })
    renderInGroup(<Page />, "admin")

    expect(await screen.findByText("Não encontramos esse jogo.")).toBeDefined()
  })
})
