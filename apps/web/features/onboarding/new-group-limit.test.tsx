import { expectChangeNotice } from "../access/test-support"
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import { readLastGroup, saveLastGroup } from "../access/last-group"
import { groupsAs } from "../group-shell/testing"
import { refusal } from "../players/test-support"
import { router } from "./navigation-testing"
import {
  alerts,
  click,
  creations,
  EMAIL,
  field,
  FIRST_PLAYERS,
  goToCourt,
  goToGoalkeeper,
  GROUP,
  LIMIT,
  limited,
  openFlow,
  quiet,
  renderFlow,
  type,
} from "./testing"

const session = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", async () => (await import("./navigation-testing")).nextNavigation)
vi.mock("../../lib/auth-client", () => ({ authClient: session }))

const TITLE = "O 2º grupo faz parte do plano Pro, que chega em breve"
const JOINED = "Pronto, a gente te avisa quando o Pro chegar."
const OFFLINE = "Sem conexão. Tenta de novo em instantes."
const JOIN = "Quero receber o aviso"
const WAITLIST = "POST /pro-waitlist"
const [RACHA, PELADA] = groupsAs("admin")

const lose = () => Promise.reject(new TypeError("Failed to fetch"))
const accepted = () => new Response(null, { status: 204 })
const refusedByLimit = () => refusal(409, "group_limit_reached", TITLE)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  session.getSession.mockResolvedValue({ data: { user: { id: "u1", name: "Rodrigo Ferraz", email: EMAIL } }, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

type Options = NonNullable<Parameters<typeof renderFlow>[0]>

const isBlocked = () => screen.findByRole("heading", { level: 2, name: TITLE })
const groupLink = () => screen.getByRole("link", { name: "Voltar para o grupo" }).getAttribute("href")
const joinButton = () => screen.getByRole("button", { name: JOIN })

async function openBlocked({ handlers, ...options }: Options = {}) {
  const flow = renderFlow({ ...options, handlers: { [LIMIT]: () => limited({}), [WAITLIST]: accepted, ...handlers } })
  await isBlocked()
  return flow
}

describe("RN-175: who already owns a group", () => {
  test("sees that the second one is of the Pro plan, and no form", async () => {
    await openBlocked()

    expect(screen.getByRole("heading", { level: 1, name: "Novo grupo" })).toBeDefined()
    expect(
      screen.getByText("Você pode participar de quantos grupos quiser. Para ser dono de mais de um, é com o Pro.")
    ).toBeDefined()
    expect(joinButton()).toBeDefined()
    expect(screen.queryByRole("textbox")).toBeNull()
    expect(screen.queryByRole("progressbar")).toBeNull()
    expect(screen.queryByText(/^Passo/)).toBeNull()
  })

  test("does not see the steps while the limit is read", async () => {
    renderFlow({ handlers: { [LIMIT]: () => new Promise(() => {}) } })
    await quiet()

    expect(screen.getByRole("status", { name: "Carregando" })).toBeDefined()
    expect(screen.queryByRole("textbox")).toBeNull()
    expect(screen.queryByText(/^Passo/)).toBeNull()
  })

  test("goes back to the last group used", async () => {
    saveLastGroup(PELADA!.id)
    await openBlocked({ handlers: { "GET /groups": () => Response.json({ groups: [GROUP, PELADA] }) } })

    expect(groupLink()).toBe(`/g/${PELADA!.slug}`)
  })

  test("goes back to the own group when the last one used is not known", async () => {
    await openBlocked({ handlers: { "GET /groups": () => Response.json({ groups: [PELADA, GROUP] }) } })

    expect(groupLink()).toBe(`/g/${GROUP.slug}`)
  })

  test("has the title of the screen kept in place, with its focus", async () => {
    let answer: (response: Response) => void = () => {}
    renderFlow({ handlers: { [LIMIT]: () => new Promise((resolve) => void (answer = resolve)) } })
    const title = screen.getByRole("heading", { level: 1 })
    title.focus()
    await waitFor(() => expect(answer).not.toBeUndefined())
    await quiet()
    await act(async () => answer(limited({})))
    await isBlocked()

    expect(document.activeElement).toBe(title)
    expect(title.isConnected).toBe(true)
  })
})

describe("the limit that cannot be read", () => {
  test("is read again when asked, and lets the flow open", async () => {
    const { api } = renderFlow({ handlers: { [LIMIT]: () => refusal(400, "bad_request", "Pedido inválido.") } })
    expect((await screen.findByRole("alert")).textContent).toContain(OFFLINE)
    expect(screen.queryByRole("textbox")).toBeNull()
    api.handlers[LIMIT] = () => limited({ canCreate: true })

    click("Tentar de novo")

    expect(await screen.findByRole("textbox", { name: "Como se chama o grupo?" })).toBeDefined()
  })

  test("does not show the block to who has the session over by then", async () => {
    session.getSession.mockResolvedValue({ data: null, error: null })
    const { queryClient } = renderFlow({ handlers: { [LIMIT]: () => limited({}) } })

    await waitFor(() => expect(queryClient.getQueryData(ACCESS_QUERY_KEY)).toEqual({ status: "signed_out" }))
    await quiet()
    expect(screen.queryByText(TITLE)).toBeNull()
  })
})

describe("asking to be told", () => {
  test("joins once, however many taps", async () => {
    let answer: (response: Response) => void = () => {}
    const { api } = await openBlocked({
      handlers: { [WAITLIST]: () => new Promise((resolve) => void (answer = resolve)) },
    })
    const button = joinButton()
    button.focus()

    act(() => {
      button.click()
      button.click()
    })
    await waitFor(() => expect(button.getAttribute("aria-busy")).toBe("true"))
    fireEvent.click(button)
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    expect(document.activeElement).toBe(button)
    await act(async () => answer(accepted()))

    const joined = await screen.findByText(JOINED)
    expect(api.writes()).toEqual([{ route: WAITLIST, body: undefined }])
    expect(screen.queryByRole("button", { name: JOIN })).toBeNull()
    expect(document.activeElement).toBe(joined)
    expect(groupLink()).toBe(`/g/${GROUP.slug}`)
  })

  test("who is already on the list opens the screen like that", async () => {
    const { api } = await openBlocked({ handlers: { [LIMIT]: () => limited({ onWaitlist: true }) } })

    expect(screen.getByText(JOINED)).toBeDefined()
    expect(screen.queryByRole("button", { name: JOIN })).toBeNull()
    expect(document.activeElement).toBe(document.body)
    expect(api.writes()).toEqual([])
  })

  test("that fails tells why and can be tried again", async () => {
    const { api } = await openBlocked({ handlers: { [WAITLIST]: lose } })

    click(JOIN)

    expect(await screen.findByText(OFFLINE)).toBeDefined()
    expect(screen.queryByText(JOINED)).toBeNull()
    await waitFor(() => expect(joinButton().getAttribute("aria-busy")).toBeNull())
    api.handlers[WAITLIST] = accepted
    click(JOIN)
    expect(await screen.findByText(JOINED)).toBeDefined()
  })

  test.each([
    ["over", null, { status: "signed_out" }],
    ["of another account", { user: { id: "u2", name: "Bia", email: "bia@email.com" } }, { account: { email: "bia@email.com" } }],
  ])("with a session %s signs nobody up, and reads the access again", async (_, data, access) => {
    const { api, queryClient } = await openBlocked()
    session.getSession.mockResolvedValue({ data, error: null })

    click(JOIN)

    await waitFor(() => expect(queryClient.getQueryData(ACCESS_QUERY_KEY)).toMatchObject(access))
    expect(api.writes()).toEqual([])
    expect(screen.queryByText(JOINED)).toBeNull()
  })
})

test("tells who signed in on another tab that nobody was signed up", async () => {
  await openBlocked()
  session.getSession.mockResolvedValue({ data: { user: { id: "u2", name: "Bia", email: "bia@email.com" } }, error: null })
  click(JOIN)

  await expectChangeNotice("O pedido de aviso não foi enviado.")
})

describe("the group created in another tab, or with its answer lost before a reload", () => {
  test("is in the list by the time the block shows", async () => {
    let answerList: (response: Response) => void = () => {}
    renderFlow({
      handlers: {
        [LIMIT]: () => limited({}),
        "GET /groups": () => new Promise((resolve) => void (answerList = resolve)),
      },
    })
    await quiet()
    expect(screen.queryByText(TITLE)).toBeNull()

    await act(async () => answerList(Response.json({ groups: [GROUP] })))

    await isBlocked()
    expect(groupLink()).toBe(`/g/${GROUP.slug}`)
  })

  test("that no list brings has a new try, and not a way to the wrong group", async () => {
    const { api, queryClient } = renderFlow({
      handlers: { [LIMIT]: () => new Promise(() => {}), "GET /groups": () => refusal(400, "bad_request", "Não deu.") },
    })
    queryClient.setQueryData(ACCESS_QUERY_KEY, (access: object) => ({ ...access, groups: [RACHA] }))
    api.handlers[LIMIT] = () => limited({})
    await act(() => queryClient.resetQueries({ queryKey: ["group-limit"] }))

    expect((await screen.findByRole("alert")).textContent).toContain(OFFLINE)
    api.handlers["GET /groups"] = () => Response.json({ groups: [RACHA, GROUP] })
    click("Tentar de novo")

    await isBlocked()
    expect(groupLink()).toBe(`/g/${GROUP.slug}`)
  })

  test("after a reload is where the person goes back to, and not to the group used before it", async () => {
    saveLastGroup(PELADA!.id)
    const { api, unmount } = await openFlow({ handlers: { "POST /groups": () => new Promise(() => {}) } })
    await goToGoalkeeper()
    click("Pular")
    await waitFor(() => expect(creations(api)).toHaveLength(1))
    const group = { ...GROUP, id: creations(api)[0]!.requestId }
    unmount()

    await openBlocked({
      address: "/new-group?step=2",
      handlers: { "GET /groups": () => Response.json({ groups: [PELADA, group] }) },
    })

    expect(groupLink()).toBe(`/g/${GROUP.slug}`)
  })
})

describe("the limit reached at the end of the flow", () => {
  async function createTooLate(options: Options = {}) {
    const flow = await openFlow({
      ...options,
      handlers: { "POST /groups": refusedByLimit, [WAITLIST]: accepted, ...options.handlers },
    })
    flow.api.handlers[LIMIT] = () => limited({})
    await goToCourt()
    type("Nome da quadra", "Arena")
    // Another tab of the same browser created it meanwhile.
    saveLastGroup(GROUP.id)
    click("Criar grupo")
    await isBlocked()
    return flow
  }

  test("shows the block, with the way to the group", async () => {
    const { api } = await createTooLate()

    expect(groupLink()).toBe(`/g/${GROUP.slug}`)
    expect(readLastGroup()).toBe(GROUP.id)
    expect(screen.queryByRole("button", { name: "Criar grupo" })).toBeNull()
    expect(alerts()).toEqual([])
    expect(creations(api)).toHaveLength(1)
  })

  test("leaves no step behind, and the title has the focus", async () => {
    await createTooLate()

    await waitFor(() => expect(window.location.search).toBe(""))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })))
  })

  test("does not open the steps again by the forward button of the browser", async () => {
    await createTooLate()
    await waitFor(() => expect(window.location.search).toBe(""))
    const visited: string[] = []
    const visit = () => visited.push(window.location.search)
    window.addEventListener("popstate", visit)

    act(() => window.history.forward())

    await waitFor(() => expect(visited).toEqual(["?step=2", ""]))
    window.removeEventListener("popstate", visit)
    expect(screen.getByRole("heading", { level: 2, name: TITLE })).toBeDefined()
  })

  test("knows who joined the waitlist in the other tab", async () => {
    const { api } = await openFlow({ handlers: { "POST /groups": refusedByLimit } })
    api.handlers[LIMIT] = () => limited({ onWaitlist: true })
    await goToGoalkeeper()
    click("Pular")

    await isBlocked()
    expect(screen.getByText(JOINED)).toBeDefined()
  })
})

test("a try without an answer and a refused one still go back to the last group used", async () => {
  saveLastGroup(PELADA!.id)
  const { api } = await openFlow({
    handlers: { "POST /groups": lose, "GET /groups": () => Response.json({ groups: [GROUP, PELADA] }) },
  })
  await goToGoalkeeper()
  click("Pular")
  await screen.findByText(OFFLINE)
  api.handlers["POST /groups"] = refusedByLimit
  api.handlers[LIMIT] = () => limited({})

  click("Tentar de novo")

  await isBlocked()
  expect(creations(api)).toHaveLength(2)
  expect(groupLink()).toBe(`/g/${PELADA!.slug}`)
})

test("503: too many changes at once keeps the answers, with the words of the API and a new try", async () => {
  const busy = "Muita coisa mudando nos seus grupos agora. Tenta de novo."
  await openFlow({ handlers: { "POST /groups": () => refusal(503, "groups_busy", busy) } })
  await goToCourt()
  type("Nome da quadra", "Arena")

  click("Criar grupo")

  expect(await screen.findByText(busy)).toBeDefined()
  expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeDefined()
  expect(field("Nome da quadra").value).toBe("Arena")
  expect(readLastGroup()).toBeNull()
})

test("a refused creation does not change the last group used", async () => {
  saveLastGroup(RACHA!.id)
  await openFlow({ handlers: { "POST /groups": () => refusal(500, "internal_error", "Algo deu errado.") } })
  await goToGoalkeeper()

  click("Pular")

  await screen.findByText("Algo deu errado.")
  expect(readLastGroup()).toBe(RACHA!.id)
})

test("the block never shows after creating with success, though the limit is reached now", async () => {
  const { api } = await openFlow()
  await goToGoalkeeper()
  api.handlers[LIMIT] = () => limited({})

  click("Pular")

  await waitFor(() => expect(router.replace).toHaveBeenCalledExactlyOnceWith(FIRST_PLAYERS))
  act(() => void window.dispatchEvent(new Event("visibilitychange")))
  await quiet()
  expect(screen.queryByText(TITLE)).toBeNull()
  expect(screen.getByText("Passo 2 de 4", { selector: "header p" })).toBeDefined()
})

test("the limit is read each time the flow opens", async () => {
  const flow = await openFlow()
  flow.leave()
  await quiet()
  flow.api.handlers[LIMIT] = () => limited({})

  await flow.reopen(isBlocked)
})
