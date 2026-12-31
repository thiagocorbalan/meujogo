import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import type { GroupRole, GroupSettings } from "@meujogo/shared"
import { RouterContext } from "next/dist/shared/lib/router-context.shared-runtime"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import { ACCESS_QUERY_KEY } from "../../../../../../../lib/query-client"
import { courtsKey, refreshAfterWrite } from "../../../../../../../features/courts/court-queries"
import { COURTS_PATH, courtOf } from "../../../../../../../features/courts/test-support"
import { groupsAs, SESSION } from "../../../../../../../features/group-shell/testing"
import { answerLeaving, closeTab, isAskingToLeave } from "../../../../../../../features/navigation/test-support"
import { announceTraversals } from "../../../../../../../features/navigation/traversal"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import { comeBackToTab, expectChangeNotice, settle, signInOnAnotherTab } from "../../../../../../../features/access/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const session = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["manage", "settings"],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: session }))

const PATH = `/groups/${SLUG}/settings`
const GET = `GET ${PATH}`
const PUT = `PUT ${PATH}`
const LIST = `GET ${COURTS_PATH}`
const SETTINGS_KEY = ["groups", SLUG, "settings"]
const COURTS_SCREEN = `/g/${SLUG}/manage/courts`
const NOTICE =
  "As mudanças valem para as sessões criadas daqui para frente. As que já existem continuam como estão."
const SAVED = "Configuração salva. Vale para as sessões criadas daqui para frente."
const LACKING = "A quadra padrão tem 3 cores de colete. Para 4 times, precisa de 4."

const arena = courtOf({ name: "Arena", isDefault: true })
const sesc = courtOf({ name: "Sesc Pompeia" })
const closed = courtOf({ name: "Quadra que fechou", isArchived: true })

const { initialElo, ...editable }: GroupSettings = {
  fieldPlayersPerTeam: 4,
  maxTeams: 3,
  sessionDurationMin: 60,
  matchDurationMin: 10,
  changeoverEnabled: false,
  changeoverMin: 2,
  goalkeeperMode: "fixed",
  rotationMode: "two_in_a_row",
  leftoverPolicy: "rotate_loser",
  assistsEnabled: true,
  drawMode: "balanced",
  eloKFactor: 32,
  initialElo: 1200,
  requiresApproval: false,
  defaultVenueId: arena.id,
}
const settings: GroupSettings = { ...editable, initialElo }

/** Every parameter that can be edited, with another value. */
const otherNumbers = {
  fieldPlayersPerTeam: 5,
  maxTeams: 2,
  sessionDurationMin: 90,
  matchDurationMin: 8,
  changeoverEnabled: true,
  changeoverMin: 0,
  eloKFactor: 24,
}
const otherChoices = {
  goalkeeperMode: "none",
  rotationMode: "winner_stays",
  leftoverPolicy: "distribute",
  drawMode: "random",
} as const
const otherSwitches = {
  assistsEnabled: false,
  requiresApproval: true,
  defaultVenueId: sesc.id,
}

beforeEach(() => {
  navigation.slug = SLUG
  session.getSession.mockResolvedValue({ data: SESSION, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

// Outside the bundler of Next, `Link` is the one of the Pages Router, and without its router it does not navigate.
const page = (
  <RouterContext value={navigation as never}>
    <Page />
  </RouterContext>
)

type Handlers = Parameters<typeof stubApi>[0]

/** An API that keeps what it is sent. */
function render({
  role = "admin",
  initial = settings,
  courts = [arena, sesc, closed],
  handlers = {},
}: { role?: GroupRole; initial?: GroupSettings; courts?: (typeof arena)[]; handlers?: Handlers } = {}) {
  let stored = initial
  const api = stubApi({
    [GET]: () => Response.json(stored),
    [LIST]: () => Response.json({ venues: courts }),
    [PUT]: ({ body }) => {
      stored = { ...stored, ...(body as Partial<GroupSettings>) }
      return Response.json(stored)
    },
    ...handlers,
  })
  return { api, queryClient: renderInGroup(page, role) }
}

async function open(options: Parameters<typeof render>[0] = {}) {
  const rendered = render(options)
  await screen.findByRole("heading", { level: 2, name: "Partida" })
  return rendered
}

/** The screen as a new visit finds it, with an empty cache and the same API. */
async function reopen() {
  cleanup()
  renderInGroup(page, "admin")
  await screen.findByRole("heading", { level: 2, name: "Partida" })
}

const number = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name })
const toggle = (name: string) => screen.getByRole("switch", { name })
const isOn = (name: string) => toggle(name).getAttribute("aria-checked") === "true"
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
const save = () => click("Salvar")
const hasSaveButton = () => screen.queryByRole("button", { name: "Salvar" }) !== null
const isHeld = () => screen.getByRole("button", { name: "Salvar" }).getAttribute("aria-disabled") === "true"
const messageOf = (control: HTMLElement) =>
  (control.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id))
    .find((element) => element?.getAttribute("role") === "alert")?.textContent

function type(name: string, value: string) {
  fill(number(name), value)
}

function fill(field: HTMLInputElement, value: string) {
  fireEvent.change(field, { target: { value } })
  fireEvent.blur(field)
}

async function chooseCourt(name: string) {
  fireEvent.click(screen.getByRole("combobox", { name: "Quadra padrão" }))
  const option = await screen.findByRole("option", { name })
  // Base UI ignores a click that did not start on the option.
  fireEvent.pointerDown(option)
  fireEvent.click(option)
}

const NUMBERS = [
  ["Jogadores de linha por time", "fieldPlayersPerTeam", 3, 11],
  ["Máximo de times", "maxTeams", 2, 6],
  ["Duração do jogo", "sessionDurationMin", 20, 300],
  ["Duração da partida", "matchDurationMin", 3, 60],
  ["Minutos de troca", "changeoverMin", 0, 10],
  ["Fator K", "eloKFactor", 8, 64],
] as const

describe("reading the settings", () => {
  test("shows that it is loading", () => {
    render({ handlers: { [GET]: () => new Promise(() => {}) } })

    expect(screen.getByRole("status", { name: "Carregando" })).toBeDefined()
    expect(screen.getByRole("heading", { level: 1, name: "Configuração" })).toBeDefined()
    expect(hasSaveButton()).toBe(false)
  })

  test.each([GET, LIST])("says when %s fails, and tries again", async (route) => {
    const { api } = render({ handlers: { [route]: () => refusal(400, "bad", "Não deu.") } })

    expect(await screen.findByText("Sem conexão. Tenta de novo em instantes.")).toBeDefined()
    api.handlers[route] = () => Response.json(route === GET ? settings : { venues: [arena] })
    click("Tentar de novo")

    expect(await screen.findByRole("heading", { level: 2, name: "Partida" })).toBeDefined()
  })

  test("a group that is gone takes the screen away", async () => {
    render({ handlers: { [GET]: () => refusal(404, "not_found", "Não encontramos.") } })

    await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: "Configuração" })).toBeNull())
  })
})

describe("editing", () => {
  test("RN-012: tells from when the changes count, and that the approval counts right away", async () => {
    await open()

    expect(screen.getByText(NOTICE)).toBeDefined()
    const helpId = toggle("Aprovar quem entra").getAttribute("aria-describedby") ?? ""
    expect(document.getElementById(helpId)?.textContent).toBe(
      "Novos membros esperam você liberar. Vale na hora, até para link já enviado."
    )
  })

  test("CA1: shows what is saved, with the initial ELO only to read", async () => {
    await open({ initial: { ...settings, changeoverEnabled: true } })

    expect(NUMBERS.map(([label]) => number(label).value)).toEqual(["4", "3", "60", "10", "2", "32"])
    const isMarked = (name: string) => screen.getByRole("radio", { name }).getAttribute("aria-checked")
    expect([isMarked("Fixo por lado"), isMarked("Rodízio no perdedor")]).toEqual(["true", "true"])
    expect(screen.getByRole("button", { name: "2 seguidas" }).getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByRole("button", { name: "Equilibrado" }).getAttribute("aria-pressed")).toBe("true")
    expect([isOn("Tempo de troca"), isOn("Marcar assistência"), isOn("Aprovar quem entra")]).toEqual([true, true, false])
    expect(screen.getByRole("combobox", { name: "Quadra padrão" }).textContent).toContain("Arena")
    expect(screen.getByText("1200")).toBeDefined()
    expect(screen.queryByRole("textbox", { name: "ELO inicial" })).toBeNull()
  })

  test("CA1: saves every number", async () => {
    const { api } = await open()

    type("Jogadores de linha por time", "5")
    click("Diminuir Máximo de times")
    type("Duração do jogo", "90")
    type("Duração da partida", "8")
    fireEvent.click(toggle("Tempo de troca"))
    type("Minutos de troca", "0")
    type("Fator K", "24")
    save()

    expect(await screen.findByText(SAVED)).toBeDefined()
    expect(api.writes()).toEqual([{ route: PUT, body: otherNumbers }])
    expect(hasSaveButton()).toBe(false)
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
  })

  test("CA1: saves every choice", async () => {
    const { api } = await open()

    fireEvent.click(screen.getByRole("radio", { name: "Sem goleiro fixo" }))
    click("Vencedor fica")
    fireEvent.click(screen.getByRole("radio", { name: "Distribuir" }))
    click("Aleatório")
    save()

    expect(await screen.findByText(SAVED)).toBeDefined()
    expect(api.writes()).toEqual([{ route: PUT, body: otherChoices }])
  })

  test("CA1: saves the switches and the default court", async () => {
    const { api } = await open()

    fireEvent.click(toggle("Marcar assistência"))
    await chooseCourt("Sesc Pompeia")
    fireEvent.click(toggle("Aprovar quem entra"))
    save()

    expect(await screen.findByText(SAVED)).toBeDefined()
    expect(api.writes()).toEqual([{ route: PUT, body: otherSwitches }])
  })

  test("CA1: opens with every value that was saved", async () => {
    const saved = { ...otherNumbers, ...otherChoices, ...otherSwitches }
    expect(Object.keys(saved).toSorted()).toEqual(Object.keys(editable).toSorted())
    await open({ initial: { ...saved, initialElo } })

    expect(NUMBERS.map(([label]) => number(label).value)).toEqual(["5", "2", "90", "8", "0", "24"])
    const isChosen = (role: "radio" | "button", name: string) => {
      const option = screen.getByRole(role, { name })
      return (option.getAttribute("aria-checked") ?? option.getAttribute("aria-pressed")) === "true"
    }
    expect([isChosen("radio", "Sem goleiro fixo"), isChosen("radio", "Distribuir")]).toEqual([true, true])
    expect([isChosen("button", "Vencedor fica"), isChosen("button", "Aleatório")]).toEqual([true, true])
    expect([isOn("Tempo de troca"), isOn("Marcar assistência"), isOn("Aprovar quem entra")]).toEqual([true, false, true])
    expect(screen.getByRole("combobox", { name: "Quadra padrão" }).textContent).toContain("Sesc Pompeia")
  })

  test("CA1: what was saved is there when it is opened again", async () => {
    await open()
    type("Fator K", "24")
    save()
    await screen.findByText(SAVED)

    await reopen()

    expect(number("Fator K").value).toBe("24")
    expect(hasSaveButton()).toBe(false)
  })

  test("the action bar is there only while something is different", async () => {
    await open()
    expect(hasSaveButton()).toBe(false)

    click("Aumentar Máximo de times")
    expect(hasSaveButton()).toBe(true)

    click("Diminuir Máximo de times")
    expect(hasSaveButton()).toBe(false)
  })

  test("without the changeover the minutes go away, and the ones that are saved stay", async () => {
    const { api } = await open({ initial: { ...settings, changeoverEnabled: true, changeoverMin: 7 } })

    type("Minutos de troca", "40")
    fireEvent.click(toggle("Tempo de troca"))
    expect(screen.queryByRole("textbox", { name: "Minutos de troca" })).toBeNull()
    save()

    await screen.findByText(SAVED)
    expect(api.writes()[0]?.body).toEqual({ changeoverEnabled: false })
  })

  test("says what the distribution does, now that it works", async () => {
    await open()

    const helpId = screen.getByRole("radio", { name: "Distribuir" }).getAttribute("aria-describedby") ?? ""
    expect(document.getElementById(helpId)?.textContent).toBe("Sem fila: as sobras completam os times.")
  })
})

describe("E1: out of the range", () => {
  test.each(NUMBERS)("CA2: %s keeps what was typed, with the error", async (label, _field, min, max) => {
    const { api } = await open({ initial: { ...settings, changeoverEnabled: true } })
    const field = number(label)
    const text = `Use um número inteiro, entre ${String(min)} e ${String(max)}.`

    for (const typed of [String(max + 1), min > 0 ? String(min - 1) : ""]) {
      fill(field, typed)
      expect(messageOf(field)).toBe(text)
      expect(field.value).toBe(typed)
    }
    save()
    expect(api.writes()).toEqual([])
    expect(document.activeElement).toBe(field)

    for (const limit of [min, max]) {
      fill(field, String(limit))
      expect(messageOf(field)).toBeUndefined()
    }
  })

  test.each(["35,5", "35.5", "-35"])("CA2: %s does not go in, and changes nothing", async (typed) => {
    await open()

    type("Duração do jogo", typed)

    expect(number("Duração do jogo").value).toBe("60")
    expect(messageOf(number("Duração do jogo"))).toBeUndefined()
    expect(hasSaveButton()).toBe(false)
  })

  test("CA2: does not complain while it is being typed", async () => {
    await open()

    fireEvent.change(number("Duração do jogo"), { target: { value: "9" } })

    expect(messageOf(number("Duração do jogo"))).toBeUndefined()
  })

  test("CA2: shows the errors of the API in their fields", async () => {
    await open({
      handlers: {
        [PUT]: () =>
          Response.json(
            {
              code: "validation_failed",
              message: "Confira os dados.",
              details: { fields: { eloKFactor: ["Use um número inteiro, entre 8 e 64."], defaultVenueId: ["Escolha uma das quadras ativas do grupo."] } },
            },
            { status: 400 }
          ),
      },
    })
    type("Fator K", "40")
    save()

    await waitFor(() => expect(messageOf(number("Fator K"))).toBe("Use um número inteiro, entre 8 e 64."))
    const court = screen.getByRole("combobox", { name: "Quadra padrão" })
    expect(messageOf(court)).toBe("Escolha uma das quadras ativas do grupo.")
    expect(court.getAttribute("aria-invalid")).toBe("true")
    expect(screen.queryByText("Confira os dados.")).toBeNull()
    expect(document.activeElement).toBe(number("Fator K"))
    expect(number("Fator K").value).toBe("40")
  })
})

describe("E2: more teams than default vests", () => {
  const lacking = () =>
    Response.json(
      { code: "not_enough_default_vests", message: "Faltam cores.", details: { fields: { maxTeams: [LACKING] } } },
      { status: 400 }
    )

  test("CA3: shows the error in the field, with the way to the vests of the chosen court", async () => {
    await open({ handlers: { [PUT]: lacking } })
    type("Máximo de times", "4")
    await chooseCourt("Sesc Pompeia")
    save()

    await waitFor(() => expect(messageOf(number("Máximo de times"))).toBe(LACKING))
    expect(number("Máximo de times").value).toBe("4")
    expect(screen.getByRole("link", { name: "Adicionar coletes à quadra" }).getAttribute("href")).toBe(
      `${COURTS_SCREEN}/${sesc.id}`
    )
  })

  test("CA3: shows the error in the number of teams even when only the court was changed", async () => {
    const { api } = await open({ handlers: { [PUT]: lacking } })
    await chooseCourt("Sesc Pompeia")
    save()

    await waitFor(() => expect(messageOf(number("Máximo de times"))).toBe(LACKING))
    expect(api.writes()[0]?.body).toEqual({ defaultVenueId: sesc.id })
    expect(document.activeElement).toBe(number("Máximo de times"))
    expect(screen.getByRole("link", { name: "Adicionar coletes à quadra" }).getAttribute("href")).toBe(
      `${COURTS_SCREEN}/${sesc.id}`
    )
  })

  test("CA3: choosing another court takes the error away", async () => {
    await open({ handlers: { [PUT]: lacking } })
    type("Máximo de times", "4")
    save()
    await screen.findByRole("link", { name: "Adicionar coletes à quadra" })

    await chooseCourt("Sesc Pompeia")

    expect(messageOf(number("Máximo de times"))).toBeUndefined()
    expect(screen.queryByRole("link", { name: "Adicionar coletes à quadra" })).toBeNull()
  })

  test("CA3: fixing the field leaves nothing of the refusal behind", async () => {
    await open({ handlers: { [PUT]: lacking } })
    type("Fator K", "40")
    type("Máximo de times", "4")
    save()
    await screen.findByRole("link", { name: "Adicionar coletes à quadra" })

    type("Máximo de times", "2")

    expect(hasSaveButton()).toBe(true)
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("CA3: the error goes away when another admin saves the same number", async () => {
    const { queryClient } = await open({ handlers: { [PUT]: lacking } })
    type("Fator K", "40")
    type("Máximo de times", "4")
    save()
    await screen.findByRole("link", { name: "Adicionar coletes à quadra" })
    await waitFor(() => expect(isHeld()).toBe(false))

    act(() => {
      queryClient.setQueryData(SETTINGS_KEY, { ...settings, maxTeams: 4 })
    })

    await waitFor(() => expect(messageOf(number("Máximo de times"))).toBeUndefined())
    expect(screen.queryByRole("link", { name: "Adicionar coletes à quadra" })).toBeNull()
  })

  test("CA3: the way to the vests does not outlive its message", async () => {
    await open({ handlers: { [PUT]: lacking } })
    type("Máximo de times", "4")
    save()
    await screen.findByRole("link", { name: "Adicionar coletes à quadra" })
    await waitFor(() => expect(isHeld()).toBe(false))

    type("Fator K", "7")
    save()

    expect(messageOf(number("Fator K"))).toBe("Use um número inteiro, entre 8 e 64.")
    expect(messageOf(number("Máximo de times"))).toBeUndefined()
    expect(screen.queryByRole("link", { name: "Adicionar coletes à quadra" })).toBeNull()
  })

  test("CA3: a number out of the range does not offer the vests", async () => {
    await open({ handlers: { [PUT]: lacking } })
    type("Máximo de times", "4")
    save()
    await screen.findByRole("link", { name: "Adicionar coletes à quadra" })

    type("Máximo de times", "7")

    expect(messageOf(number("Máximo de times"))).toBe("Use um número inteiro, entre 2 e 6.")
    expect(screen.queryByRole("link", { name: "Adicionar coletes à quadra" })).toBeNull()
  })
})

describe("the default court", () => {
  test("offers only the active ones", async () => {
    await open()
    fireEvent.click(screen.getByRole("combobox", { name: "Quadra padrão" }))

    const options = within(await screen.findByRole("listbox")).getAllByRole("option")
    expect(options.map((option) => option.textContent)).toEqual(["Arena", "Sesc Pompeia"])
  })

  test("without any court, leads to a new one, and the rest can still be saved", async () => {
    const { api } = await open({ initial: { ...settings, defaultVenueId: null }, courts: [] })

    expect(screen.queryByRole("combobox")).toBeNull()
    expect(screen.getByText("Nenhuma quadra ainda.")).toBeDefined()
    expect(screen.getByRole("link", { name: "Adicionar quadra" }).getAttribute("href")).toBe(`${COURTS_SCREEN}/new`)

    type("Fator K", "40")
    save()
    await screen.findByText(SAVED)
    expect(api.writes()[0]?.body).toEqual({ eloKFactor: 40 })
  })
})

describe("a default court that leaves the list", () => {
  const Q1 = courtOf({ name: "Quadra 1", isDefault: true })
  const Q2 = courtOf({ name: "Quadra 2" })
  const Q3 = courtOf({ name: "Quadra 3" })
  const REFUSED = "Escolha uma das quadras ativas do grupo."
  const initial = { ...settings, defaultVenueId: Q1.id }
  const combobox = () => screen.getByRole("combobox", { name: "Quadra padrão" })
  const withoutQ2 = () => Response.json({ venues: [Q1, { ...Q2, isArchived: true }, Q3] })
  const refuse = () =>
    Response.json(
      { code: "invalid_default_venue", message: "Confira.", details: { fields: { defaultVenueId: [REFUSED] } } },
      { status: 400 }
    )

  /** The other admin archives the court chosen here, and maybe marks another. */
  function archiveQ2(api: ReturnType<typeof stubApi>, defaultVenueId: string) {
    const keep = api.handlers[PUT]
    api.handlers[LIST] = withoutQ2
    api.handlers[GET] = () => Response.json({ ...initial, defaultVenueId })
    api.handlers[PUT] = (call) =>
      (call.body as GroupSettings).defaultVenueId === Q2.id || !keep ? refuse() : keep(call)
  }

  test("saving something else does not send the court, and shows the one that is saved", async () => {
    const { api } = await open({ initial, courts: [Q1, Q2, Q3] })
    await chooseCourt("Quadra 2")
    save()
    await screen.findByText(SAVED)
    archiveQ2(api, Q3.id)
    api.handlers[PUT] = ({ body }) => Response.json({ ...initial, defaultVenueId: Q3.id, ...(body as object) })

    type("Duração do jogo", "90")
    save()

    await waitFor(() => expect(combobox().textContent).toContain("Quadra 3"))
    expect(hasSaveButton()).toBe(false)
    expect(api.writes().at(-1)?.body).toEqual({ sessionDurationMin: 90 })
  })

  test("reading again by itself does not make a change", async () => {
    const { api, queryClient } = await open({ initial, courts: [Q1, Q2, Q3] })
    await chooseCourt("Quadra 2")
    save()
    await screen.findByText(SAVED)
    archiveQ2(api, Q3.id)

    await act(() => queryClient.refetchQueries({ queryKey: courtsKey(SLUG) }))
    await waitFor(() => expect(combobox().textContent).toContain("Escolha a quadra"))
    expect(hasSaveButton()).toBe(false)
    await act(() => queryClient.refetchQueries({ queryKey: SETTINGS_KEY }))

    await waitFor(() => expect(combobox().textContent).toContain("Quadra 3"))
    expect(hasSaveButton()).toBe(false)
  })

  test("the error stays until another one is chosen", async () => {
    const { api } = await open({ initial, courts: [Q1, Q2, Q3] })
    await chooseCourt("Quadra 2")
    archiveQ2(api, Q1.id)
    save()

    await waitFor(() => expect(messageOf(combobox())).toBe(REFUSED))
    await waitFor(() => expect(isHeld()).toBe(false))
    await waitFor(() => expect(combobox().textContent).toContain("Escolha a quadra"))
    expect(messageOf(combobox())).toBe(REFUSED)
    save()
    await waitFor(() => expect(api.writes()).toHaveLength(2))
    expect(api.writes()[1]?.body).toMatchObject({ defaultVenueId: Q2.id })

    await waitFor(() => expect(messageOf(combobox())).toBe(REFUSED))
    await waitFor(() => expect(isHeld()).toBe(false))
    await chooseCourt("Quadra 3")
    expect(messageOf(combobox())).toBeUndefined()
    save()
    await screen.findByText(SAVED)
    expect(api.writes()[2]?.body).toMatchObject({ defaultVenueId: Q3.id })
  })

  test("typing the name on the closed list is still a choice", async () => {
    await open({ initial, courts: [Q1, courtOf({ name: "Sesc Pompeia" })] })
    await chooseCourt("Quadra 1")

    await waitFor(() => expect(combobox().getAttribute("aria-expanded")).toBe("false"))
    act(() => combobox().focus())
    fireEvent.keyDown(combobox(), { key: "s" })

    await waitFor(() => expect(combobox().textContent).toContain("Sesc Pompeia"))
    expect(hasSaveButton()).toBe(true)
  })
})

describe("saving", () => {
  test("two taps send it once, and the fields wait", async () => {
    let answer: (response: Response) => void = () => {}
    const { api } = await open({ handlers: { [PUT]: () => new Promise((resolve) => (answer = resolve)) } })
    type("Fator K", "40")

    const button = screen.getByRole("button", { name: "Salvar" })
    fireEvent.click(button)
    fireEvent.click(button)

    await waitFor(() => expect(button.getAttribute("aria-busy")).toBe("true"))
    expect(number("Fator K").readOnly).toBe(true)
    act(() => answer(Response.json({ ...settings, eloKFactor: 40 })))
    await screen.findByText(SAVED)
    expect(api.writes()).toHaveLength(1)
  })

  test("the courts and the players are read again", async () => {
    const { queryClient, api } = await open()
    const playersKey = ["groups", SLUG, "players", "all"]
    queryClient.setQueryData(playersKey, { players: [] })
    const readsOfCourts = () => api.reads().filter(({ route }) => route === LIST).length
    expect(readsOfCourts()).toBe(1)

    type("Fator K", "40")
    save()
    await screen.findByText(SAVED)

    await waitFor(() => expect(readsOfCourts()).toBe(2))
    expect(queryClient.getQueryState(playersKey)?.isInvalidated).toBe(true)
  })

  test("settings read again behind the form do not erase what was typed, and bring the rest", async () => {
    const { queryClient, api } = await open()
    type("Fator K", "40")

    act(() => {
      queryClient.setQueryData(SETTINGS_KEY, { ...settings, eloKFactor: 16, matchDurationMin: 12 })
    })

    await waitFor(() => expect(number("Duração da partida").value).toBe("12"))
    expect(number("Fator K").value).toBe("40")
    save()
    await screen.findByText(SAVED)
    expect(api.writes()[0]?.body).toEqual({ eloKFactor: 40 })
  })

  test("an old screen does not turn off the approval that another admin turned on", async () => {
    const { api, queryClient } = await open()
    api.handlers[PUT] = ({ body }) => Response.json({ ...settings, requiresApproval: true, ...(body as object) })
    type("Fator K", "40")
    save()
    await screen.findByText(SAVED)

    expect(api.writes()[0]?.body).toEqual({ eloKFactor: 40 })
    expect(queryClient.getQueryData(SETTINGS_KEY)).toMatchObject({ requiresApproval: true })
    expect(isOn("Aprovar quem entra")).toBe(true)
  })

  test("a field put back to what is saved follows the settings again", async () => {
    const { queryClient } = await open()
    click("Aumentar Máximo de times")
    click("Diminuir Máximo de times")

    act(() => {
      queryClient.setQueryData(SETTINGS_KEY, { ...settings, maxTeams: 5 })
    })

    await waitFor(() => expect(number("Máximo de times").value).toBe("5"))
    expect(hasSaveButton()).toBe(false)
  })

  test("a field that the settings reach by themselves follows them from then on", async () => {
    const { queryClient } = await open()
    type("Máximo de times", "5")

    for (const maxTeams of [5, 2]) {
      act(() => {
        queryClient.setQueryData(SETTINGS_KEY, { ...settings, maxTeams })
      })
      await waitFor(() => expect(hasSaveButton()).toBe(false))
    }

    await waitFor(() => expect(number("Máximo de times").value).toBe("2"))
  })

  test("an answer that was lost after it was saved is confirmed by reading again", async () => {
    const { api } = await open()
    api.handlers[PUT] = () => {
      api.handlers[GET] = () => Response.json({ ...settings, eloKFactor: 40 })
      return Promise.reject(new TypeError("Failed to fetch"))
    }
    type("Fator K", "40")
    save()

    expect(await screen.findByText(SAVED)).toBeDefined()
    expect(hasSaveButton()).toBe(false)
    expect(number("Fator K").value).toBe("40")
    type("Fator K", "41")
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("the settings are read again before saving when a court was written, and the new default is left alone", async () => {
    const { api, queryClient } = await open()
    let answer: (response: Response) => void = () => {}
    api.handlers[GET] = () => new Promise((resolve) => (answer = resolve))
    type("Fator K", "40")

    act(() => refreshAfterWrite(queryClient, SLUG, null))
    await waitFor(() => expect(isHeld()).toBe(true))
    save()
    fireEvent.submit(number("Fator K"))
    expect(api.writes()).toEqual([])

    act(() => answer(Response.json({ ...settings, defaultVenueId: sesc.id })))
    await waitFor(() => expect(isHeld()).toBe(false))
    save()
    await screen.findByText(SAVED)
    expect(api.writes()[0]?.body).toEqual({ eloKFactor: 40 })
  })

  test("waits for a court that is still being written, and then reads the settings again", async () => {
    const { api, queryClient } = await open()
    type("Fator K", "40")
    let finish: (value: null) => void = () => {}
    act(() => {
      const writing = queryClient.getMutationCache().build(queryClient, {
        mutationKey: courtsKey(SLUG),
        mutationFn: () => new Promise<null>((resolve) => (finish = resolve)),
        onSettled: () => refreshAfterWrite(queryClient, SLUG, null),
      })
      void writing.execute(undefined)
    })

    await waitFor(() => expect(isHeld()).toBe(true))
    save()
    expect(api.writes()).toEqual([])

    api.handlers[GET] = () => Response.json({ ...settings, defaultVenueId: sesc.id })
    act(() => finish(null))
    await waitFor(() => expect(isHeld()).toBe(false))
    save()
    await screen.findByText(SAVED)
    expect(api.writes()[0]?.body).toEqual({ eloKFactor: 40 })
  })

  test("does not save over settings that could not be read again, and offers to try", async () => {
    const { api, queryClient } = await open()
    type("Fator K", "40")
    api.handlers[GET] = () => refusal(400, "bad", "Não deu.")

    act(() => refreshAfterWrite(queryClient, SLUG, null))

    expect((await screen.findByRole("alert")).textContent).toBe("Não deu para conferir o que já está salvo. Não deu.")
    fireEvent.submit(number("Fator K"))
    expect(isHeld()).toBe(true)
    expect(api.writes()).toEqual([])

    api.handlers[GET] = () => Response.json({ ...settings, defaultVenueId: sesc.id })
    click("Tentar de novo")
    await waitFor(() => expect(isHeld()).toBe(false))
    expect(screen.queryByRole("alert")).toBeNull()
    save()
    await screen.findByText(SAVED)
    expect(api.writes()[0]?.body).toEqual({ eloKFactor: 40 })
  })

  test("a session that ended does not hold the next try", async () => {
    const { api } = await open({ handlers: { [PUT]: () => refusal(401, "unauthorized", "Entre de novo.") } })
    type("Fator K", "40")
    save()
    await screen.findByRole("link", { name: "Entrar em outra aba" })
    expect(api.reads().filter(({ route }) => route === GET)).toHaveLength(1)

    api.handlers[PUT] = () => Response.json({ ...settings, eloKFactor: 40 })
    save()
    await screen.findByText(SAVED)
  })

  test("a session that ended before sending reads nothing again, and keeps what was typed", async () => {
    const { api } = await open()
    const readsBefore = api.reads().length
    session.getSession.mockResolvedValue({ data: null, error: null })
    type("Fator K", "40")
    save()

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Sua sessão acabou. Entre em outra aba e volte aqui para tentar de novo."
    )
    await act(settle)
    expect(number("Fator K").value).toBe("40")
    expect(api.writes()).toEqual([])
    // Refused as well, it would take the person to the sign-in, and the form with it.
    expect(api.reads()).toHaveLength(readsBefore)
  })

  test("CA4: says that the role is gone, and keeps what was typed", async () => {
    const { queryClient } = await open()
    type("Fator K", "40")

    act(() => {
      queryClient.setQueryData(ACCESS_QUERY_KEY, (access: object) => ({ ...access, groups: groupsAs("player") }))
    })

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Você não é mais admin. O que você mudou continua aqui, mas só um admin pode salvar."
    )
    expect(number("Fator K").value).toBe("40")
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Salvar" }).disabled).toBe(true)
  })

  test.each([
    ["the settings are busy", () => refusal(503, "settings_busy", "Muita coisa mudando agora."), "Muita coisa mudando agora."],
    ["there is no connection", () => Promise.reject(new TypeError("Failed to fetch")), "Sem conexão. Tenta de novo em instantes."],
  ])("when %s, says it, keeps what was typed and lets it be sent again", async (_, refuse, text) => {
    const { api } = await open({ handlers: { [PUT]: refuse } })
    type("Fator K", "40")
    save()

    expect((await screen.findByRole("alert")).textContent).toBe(text)
    expect(number("Fator K").value).toBe("40")
    api.handlers[PUT] = () => Response.json({ ...settings, eloKFactor: 40 })
    await waitFor(() => expect(isHeld()).toBe(false))
    save()
    await screen.findByText(SAVED)
  })

  test("CA4: a role lost with the screen open shows the text of the API and reads the role again", async () => {
    const REFUSED = "Você não tem permissão para isso."
    const { queryClient } = await open({ handlers: { [PUT]: () => refusal(403, "forbidden", REFUSED) } })
    const readsOfAccess = session.getSession.mock.calls.length
    type("Fator K", "40")
    save()

    expect((await screen.findByRole("alert")).textContent).toBe(REFUSED)
    await waitFor(() => expect(session.getSession.mock.calls.length).toBeGreaterThan(readsOfAccess))

    act(() => {
      queryClient.setQueryData(ACCESS_QUERY_KEY, (access: object) => ({ ...access, groups: groupsAs("player") }))
    })
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", { name: "Salvar" }).disabled).toBe(true))
    expect(screen.getByRole("alert").textContent).toBe(REFUSED)
    expect(number("Fator K").value).toBe("40")
  })
})

describe("leaving", () => {
  const PARENT = `/g/${SLUG}/manage`
  const lacking = () =>
    Response.json(
      { code: "not_enough_default_vests", message: "Faltam cores.", details: { fields: { maxTeams: [LACKING] } } },
      { status: 400 }
    )
  const link = (name: string) => screen.getByRole("link", { name })

  beforeAll(announceTraversals)

  test("asks on the back button, and staying keeps what was typed", async () => {
    await open()
    type("Fator K", "40")

    click("Voltar")
    await answerLeaving("Continuar editando")
    expect(number("Fator K").value).toBe("40")
    expect(navigation.replace).not.toHaveBeenCalled()

    click("Voltar")
    await answerLeaving("Sair")
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(PARENT)
  })

  test("asks on the back of the browser, which goes on when the person agrees", async () => {
    window.history.pushState(null, "", "/before")
    window.history.pushState(null, "", "/settings")
    await open()
    type("Fator K", "40")

    window.history.back()
    await waitFor(() => expect(isAskingToLeave()).toBe(true))
    await waitFor(() => expect(window.location.pathname).toBe("/settings"))
    await answerLeaving("Continuar editando")
    expect(number("Fator K").value).toBe("40")

    window.history.back()
    await waitFor(() => expect(isAskingToLeave()).toBe(true))
    await waitFor(() => expect(window.location.pathname).toBe("/settings"))
    await answerLeaving("Sair")
    await waitFor(() => expect(window.location.pathname).toBe("/before"))
  })

  test.each(["", "40", "7"])("a number field with %j is a change, even when it cannot be saved", async (typed) => {
    await open()
    type("Fator K", typed)

    expect(closeTab()).toBe(true)
    click("Voltar")
    await answerLeaving("Continuar editando")
  })

  test("asks nothing without changes, or once they are undone by hand", async () => {
    await open()
    expect(closeTab()).toBe(false)

    type("Fator K", "40")
    expect(closeTab()).toBe(true)
    type("Fator K", "32")

    expect(closeTab()).toBe(false)
    click("Voltar")
    expect(isAskingToLeave()).toBe(false)
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(PARENT)
  })

  test("asks nothing after saving, and asks again after another change", async () => {
    await open()
    type("Fator K", "40")
    save()
    await screen.findByText(SAVED)

    expect(closeTab()).toBe(false)
    click("Voltar")
    expect(isAskingToLeave()).toBe(false)
    expect(navigation.replace).toHaveBeenCalledTimes(1)

    type("Fator K", "41")
    expect(closeTab()).toBe(true)
    click("Voltar")
    await answerLeaving("Continuar editando")
    expect(navigation.replace).toHaveBeenCalledTimes(1)
  })

  test("asks while it is being saved, and stops asking when it is", async () => {
    let answer: (response: Response) => void = () => {}
    const { api } = await open({ handlers: { [PUT]: () => new Promise((resolve) => (answer = resolve)) } })
    type("Fator K", "40")
    save()
    await waitFor(() => expect(api.writes()).toHaveLength(1))

    expect(closeTab()).toBe(true)
    click("Voltar")
    expect(isAskingToLeave()).toBe(true)

    act(() => answer(Response.json({ ...settings, eloKFactor: 40 })))
    await waitFor(() => expect(isAskingToLeave()).toBe(false))
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test.each([
    ["Adicionar quadra", `${COURTS_SCREEN}/new`],
    ["Adicionar coletes à quadra", `${COURTS_SCREEN}/${arena.id}`],
  ])("asks on %s, and in another tab it does not", async (name, path) => {
    const hasNoCourt = name === "Adicionar quadra"
    await open({
      handlers: { [PUT]: lacking },
      ...(hasNoCourt ? { initial: { ...settings, defaultVenueId: null }, courts: [] } : {}),
    })
    type("Máximo de times", "4")
    if (!hasNoCourt) save()
    await screen.findByRole("link", { name })

    let isLeftToBrowser = false
    const onClick = (event: Event) => {
      isLeftToBrowser = !event.defaultPrevented
      // jsdom does not open pages.
      event.preventDefault()
    }
    window.addEventListener("click", onClick, { once: true })
    fireEvent.click(link(name), { ctrlKey: true })
    expect([isLeftToBrowser, isAskingToLeave()]).toEqual([true, false])

    fireEvent.click(link(name))
    await answerLeaving("Continuar editando")
    expect(navigation.push).not.toHaveBeenCalled()
    expect(number("Máximo de times").value).toBe("4")

    fireEvent.click(link(name))
    await answerLeaving("Sair")
    expect(navigation.push).toHaveBeenCalledExactlyOnceWith(path)
  })

  test("follows the link to a new court at once without changes", async () => {
    await open({ initial: { ...settings, defaultVenueId: null }, courts: [] })

    fireEvent.click(link("Adicionar quadra"))

    expect(isAskingToLeave()).toBe(false)
    expect(navigation.push).toHaveBeenCalledExactlyOnceWith(`${COURTS_SCREEN}/new`)
  })
})

describe.each(["moderator", "player"] as const)("CA4: the %s", (role) => {
  test("reads the values, without any field or action", async () => {
    await open({ role, initial: { ...settings, changeoverEnabled: true, drawMode: "random" } })

    const rows = screen.getAllByRole("term").map((term) => [term.textContent, term.nextElementSibling?.textContent])
    expect(rows).toEqual([
      ["Jogadores de linha por time", "4"],
      ["Máximo de times", "3"],
      ["Duração do jogo", "60 min"],
      ["Duração da partida", "10 min"],
      ["Tempo de troca", "2 min"],
      ["Como funciona o gol", "Fixo por lado"],
      ["Quem fica depois da 2ª partida", "2 seguidas"],
      ["Quem sobra", "Rodízio no perdedor"],
      ["Modo padrão", "Aleatório"],
      ["Marcar assistência", "Ligado"],
      ["Fator K", "32"],
      ["ELO inicial", "1200"],
      ["Quadra padrão", "Arena"],
      ["Aprovar quem entra", "Desligado"],
    ])
    expect(screen.getAllByRole("heading", { level: 2 }).map((title) => title.textContent)).toEqual([
      "Partida",
      "Goleiros",
      "Rotação",
      "Sobras",
      "Sorteio",
      "ELO",
      "Quadra",
      "Entrada",
    ])
    for (const control of ["textbox", "switch", "radio", "combobox"]) expect(screen.queryByRole(control)).toBeNull()
    expect(screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Voltar"])
  })

  test("reads that there is no court and no changeover", async () => {
    await open({ role, initial: { ...settings, defaultVenueId: null }, courts: [] })

    const valueOf = (label: string) => screen.getByText(label, { selector: "dt" }).nextElementSibling?.textContent
    expect([valueOf("Tempo de troca"), valueOf("Quadra padrão")]).toEqual(["Desligado", "Nenhuma"])
    expect(screen.queryByRole("link", { name: "Adicionar quadra" })).toBeNull()
  })
})

test("saves nothing when somebody else signed in on another tab", async () => {
  const { api, queryClient } = await open()
  await signInOnAnotherTab({ queryClient, ...api, ...session })
  type("Máximo de times", "4")
  save()

  await expectChangeNotice("A configuração não foi salva.")
  expect(api.writes()).toEqual([])
})

test("a save on its way does not hold the one of who signed in after", async () => {
  const { api, queryClient } = await open({ handlers: { [PUT]: () => new Promise(() => {}) } })
  await signInOnAnotherTab({ queryClient, ...api, ...session })
  session.getSession.mockResolvedValueOnce({ data: SESSION, error: null })
  type("Máximo de times", "4")
  save()
  await waitFor(() => expect(api.writes()).toHaveLength(1))
  await comeBackToTab(queryClient)
  await waitFor(() => expect(number("Máximo de times").value).toBe("3"))
  type("Máximo de times", "5")
  save()

  await waitFor(() => expect(api.writes().map(({ body }) => body)).toEqual([{ maxTeams: 4 }, { maxTeams: 5 }]))
})

test("what one person saved is not stored for who signed in while it was on its way", async () => {
  let answer: (response: Response) => void = () => {}
  const saved = new Promise<Response>((resolve) => (answer = resolve))
  const { api, queryClient } = await open({ handlers: { [PUT]: () => saved } })
  await signInOnAnotherTab({ queryClient, ...api, ...session })
  session.getSession.mockResolvedValueOnce({ data: SESSION, error: null })
  type("Máximo de times", "4")
  save()
  await waitFor(() => expect(api.writes()).toHaveLength(1))
  await comeBackToTab(queryClient)
  answer(Response.json({ ...settings, maxTeams: 4 }))
  await act(settle)

  expect(queryClient.getQueryData<GroupSettings>(SETTINGS_KEY)?.maxTeams).toBe(3)
  expect(screen.queryByText(SAVED)).toBeNull()
})
