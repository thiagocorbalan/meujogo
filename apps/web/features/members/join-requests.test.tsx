import { expectChangeNotice, signInOnAnotherTab } from "../access/test-support"
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import type { GroupRole } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { authClient } from "../../lib/auth-client"
import { groupsAs, SESSION } from "../group-shell/testing"
import { refusal, renderInGroup, SLUG, stubApi } from "../players/test-support"
import type { JoinRequest } from "./join-request-queries"
import { MembersScreen } from "./members-screen"
import { memberOf, MEMBERS_PATH } from "./test-support"

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "racha-do-bolinha" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSelectedLayoutSegments: () => ["manage", "members"],
}))
vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

const PATH = `/groups/${SLUG}/join-requests`
const LIST = `GET ${PATH}`
const requestedAt = "2026-12-20T15:00:00Z"

const igor: JoinRequest = {
  id: "22222222-2222-4222-8222-000000000001",
  accountName: "Igor",
  choice: {
    kind: "existing",
    player: {
      id: "11111111-1111-4111-8111-000000000001",
      name: "Igor Matos",
      nickname: "Igão",
      position: "outfield",
      avatarUrl: null,
    },
  },
  requestedAt,
}
const nameless: JoinRequest = {
  ...igor,
  id: "22222222-2222-4222-8222-000000000002",
  accountName: null,
}
const newcomer: JoinRequest = {
  id: "22222222-2222-4222-8222-000000000003",
  accountName: "Caio Souza Google",
  choice: { kind: "new", name: "Caio", position: "goalkeeper" },
  requestedAt,
}

const APPROVE = `POST ${PATH}/${igor.id}/approve`
const DECLINE = `POST ${PATH}/${igor.id}/decline`

/** What the API holds, which another admin can change. */
let waiting: JoinRequest[]

function open(requests: JoinRequest[], handlers: Parameters<typeof stubApi>[0] = {}, role: GroupRole = "admin") {
  waiting = requests
  const answer = (status: "active" | "declined") => () => {
    waiting = waiting.filter(({ id }) => id !== igor.id)
    return Response.json({ status })
  }
  const api = stubApi({
    [LIST]: () => Response.json({ requests: waiting }),
    [`GET ${MEMBERS_PATH}`]: () => Response.json({ members: [memberOf({ name: "Rodrigo", role: "owner" })] }),
    "GET /groups": () => Response.json({ groups: groupsAs(role) }),
    [APPROVE]: answer("active"),
    [DECLINE]: answer("declined"),
    ...handlers,
  })
  return { ...api, queryClient: renderInGroup(<MembersScreen />, role) }
}

function deferred() {
  let answer: (response: Response) => void = () => {}
  const response = new Promise<Response>((resolve) => (answer = resolve))
  return { response, answer: (value: Response) => answer(value) }
}

async function askDecline(question: string) {
  await press("Recusar Igor")
  return within(await screen.findByRole("alertdialog", { name: question }))
}

async function confirmDecline() {
  const question = await askDecline("Recusar o pedido de Igor?")
  const confirm = question.getByRole("button", { name: "Recusar" })
  confirm.focus()
  fireEvent.click(confirm)
  return question
}

const section = () => screen.findByRole("region", { name: "Pedidos pendentes" })
const press = async (name: string) => {
  const button = await screen.findByRole("button", { name })
  button.focus()
  fireEvent.click(button)
}
const count = (api: Pick<ReturnType<typeof stubApi>, "reads">, route: string) => api.reads().filter((call) => call.route === route).length

beforeEach(() => {
  vi.mocked(authClient.getSession).mockResolvedValue({ data: SESSION, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe("CA7: who waits to enter", () => {
  test("shows who it is and which player they chose", async () => {
    open([igor, nameless, newcomer])

    const rows = within(await section()).getAllByRole("listitem").map((row) => row.textContent)
    expect(rows[0]).toContain("IgorJogador: Igão")
    expect(rows[1]).toContain("Sem nomeJogador: Igão")
    expect(rows[2]).toContain("CaioSou novo · Goleiro")
    expect(screen.queryByText("Só você no grupo por enquanto.")).toBeNull()
  })

  test("says nothing about being alone until the requests are read", async () => {
    const api = open([], { [LIST]: () => new Promise(() => {}) })
    await screen.findByText("Rodrigo")
    await waitFor(() => expect(count(api, LIST)).toBe(1))

    expect(screen.queryByText("Só você no grupo por enquanto.")).toBeNull()
  })

  test("takes no space when there is nobody", async () => {
    open([])

    expect(await screen.findByText("Só você no grupo por enquanto.")).toBeDefined()
    expect(screen.queryByText("Pendentes")).toBeNull()
  })

  test.each(["moderator", "player"] as const)("is not even asked for the %s", async (role) => {
    const api = open([igor], {}, role)
    await screen.findByText("Rodrigo")

    expect(screen.queryByText("Pendentes")).toBeNull()
    expect(count(api, LIST)).toBe(0)
  })

  test("a failure to read keeps the members and offers to try again", async () => {
    const api = open([igor], { [LIST]: () => new Response(null, { status: 400 }) })
    expect(await screen.findByText("Não deu para carregar os pedidos.")).toBeDefined()
    expect(screen.getByText("Rodrigo")).toBeDefined()
    expect(screen.queryByText("Só você no grupo por enquanto.")).toBeNull()
    api.handlers[LIST] = () => Response.json({ requests: waiting })
    await press("Tentar de novo")

    expect(await section()).toBeDefined()
  })
})

describe("CA7: answering", () => {
  test("approving takes the request away and reads the members again", async () => {
    const { queryClient, ...api } = open([igor, newcomer])
    const playersKey = ["groups", SLUG, "players", "all"]
    queryClient.setQueryData(playersKey, { players: [] })
    await press("Aprovar Igor")

    expect(await screen.findByText("Pedido de Igor aprovado.")).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("button", { name: "Aprovar Igor" })).toBeNull())
    expect(screen.getByRole("button", { name: "Aprovar Caio" })).toBeDefined()
    await waitFor(() => expect(count(api, `GET ${MEMBERS_PATH}`)).toBe(2))
    expect(queryClient.getQueryState(playersKey)?.isInvalidated).toBe(true)
    expect(document.activeElement).toBe(await section())
  })

  test("a reading from before the answer does not bring the request back for who already left the screen", async () => {
    const { queryClient, ...api } = open([igor, newcomer])
    await section()
    const KEY = ["groups", SLUG, "join-requests"]
    const [old, approval] = [deferred(), deferred()]
    api.handlers[LIST] = () => old.response
    api.handlers[APPROVE] = () => approval.response
    void queryClient.invalidateQueries({ queryKey: KEY })
    await press("Aprovar Igor")
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    cleanup()
    await act(async () => approval.answer(Response.json({ status: "active" })))
    await waitFor(() => expect(queryClient.getQueryData(KEY)).toEqual([newcomer]))

    await act(async () => old.answer(Response.json({ requests: [igor, newcomer] })))

    expect(queryClient.getQueryData(KEY)).toEqual([newcomer])
  })

  test("a reading from before the answer does not bring the request back", async () => {
    const { queryClient, ...api } = open([igor, newcomer])
    await section()
    const old = deferred()
    api.handlers[LIST] = () => old.response
    void queryClient.invalidateQueries({ queryKey: ["groups", SLUG, "join-requests"] })
    await waitFor(() => expect(count(api, LIST)).toBe(2))
    api.handlers[LIST] = () => new Promise(() => {})
    await press("Aprovar Igor")
    await screen.findByText("Pedido de Igor aprovado.")

    await act(async () => old.answer(Response.json({ requests: [igor, newcomer] })))

    expect(screen.queryByRole("button", { name: "Aprovar Igor" })).toBeNull()
  })

  test("declining asks first, and giving up goes back to the button", async () => {
    const api = open([igor])
    const question = await askDecline("Recusar o pedido de Igor?")
    expect(question.getByText("A pessoa pode pedir de novo pelo link.")).toBeDefined()
    fireEvent.click(question.getByRole("button", { name: "Cancelar" }))

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Recusar Igor" }))
    expect(api.writes()).toEqual([])
  })

  test("the question does without a name that nobody knows", async () => {
    open([nameless])
    await press("Recusar Sem nome")

    expect(await screen.findByRole("alertdialog", { name: "Recusar esse pedido?" })).toBeDefined()
  })

  test("declining the last one takes the section away", async () => {
    const api = open([igor])
    await confirmDecline()

    expect(await screen.findByText("Pedido de Igor recusado.")).toBeDefined()
    await waitFor(() => expect(screen.queryByText("Pendentes")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })))
    expect(api.writes().map(({ route }) => route)).toEqual([DECLINE])
  })

  test("declining one of them leaves the focus on the others", async () => {
    open([igor, newcomer])
    await confirmDecline()
    await screen.findByText("Pedido de Igor recusado.")

    const others = await section()
    await waitFor(() => expect(document.activeElement).toBe(others))
  })

  test("the focus goes to the others also when the question takes time to fade away", async () => {
    let finish: () => void = () => {}
    const finished = new Promise<void>((resolve) => (finish = resolve))
    Element.prototype.getAnimations = () => [{ finished, pending: false, playState: "running" } as unknown as Animation]
    try {
      open([igor, newcomer])
      await confirmDecline()
      await screen.findByText("Pedido de Igor recusado.")

      await act(async () => finish())

      const others = await section()
      await waitFor(() => expect(document.activeElement).toBe(others))
    } finally {
      Reflect.deleteProperty(Element.prototype, "getAnimations")
    }
  })

  test("two taps answer once", async () => {
    const api = open([igor], { [APPROVE]: () => new Promise(() => {}) })
    const approve = await screen.findByRole("button", { name: "Aprovar Igor" })
    act(() => {
      approve.click()
      approve.click()
    })

    await waitFor(() => expect(api.writes().map(({ route }) => route)).toEqual([APPROVE]))
  })
})

describe("when answering fails", () => {
  test.each([
    ["request_already_answered", "Esse pedido já foi respondido."],
    ["player_already_claimed", "Alguém acabou de escolher esse nome."],
  ])("%s is told, and the list is read again", async (code, message) => {
    open([igor, newcomer], {
      [APPROVE]: () => {
        waiting = [newcomer]
        return refusal(409, code, message)
      },
    })
    await press("Aprovar Igor")

    expect(await screen.findByText(message)).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("button", { name: "Aprovar Igor" })).toBeNull())
  })

  test("a lost answer does not say whose it was", async () => {
    open([igor, newcomer], {
      [APPROVE]: () => {
        waiting = [newcomer]
        return Promise.reject(new TypeError("Failed to fetch"))
      },
    })
    await press("Aprovar Igor")

    expect(await screen.findByText("Esse pedido já foi respondido.")).toBeDefined()
    expect(screen.queryByText("Pedido de Igor aprovado.")).toBeNull()
  })

  test("without a connection, the request stays to try again", async () => {
    open([igor], { [APPROVE]: () => Promise.reject(new TypeError("Failed to fetch")) })
    await press("Aprovar Igor")

    expect((await screen.findByRole("alert")).textContent).toBe("Sem conexão. Tenta de novo em instantes.")
    expect(screen.getByRole("button", { name: "Aprovar Igor" })).toBeDefined()
  })

  test("declining without a connection says so in the question, to try again", async () => {
    const api = open([igor], { [DECLINE]: () => Promise.reject(new TypeError("Failed to fetch")) })
    const question = await confirmDecline()

    expect((await question.findByRole("alert")).textContent).toBe("Sem conexão. Tenta de novo em instantes.")
    api.handlers[DECLINE] = () => {
      waiting = []
      return Response.json({ status: "declined" })
    }
    fireEvent.click(question.getByRole("button", { name: "Recusar" }))

    expect(await screen.findByText("Pedido de Igor recusado.")).toBeDefined()
  })

  test("declining what was already answered closes the question", async () => {
    open([igor], {
      [DECLINE]: () => {
        waiting = []
        return refusal(409, "request_already_answered", "Esse pedido já foi respondido.")
      },
    })
    await confirmDecline()

    expect(await screen.findByText("Esse pedido já foi respondido.")).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 })))
  })

  test.each([
    ["approving", () => press("Aprovar Igor")],
    ["declining", confirmDecline],
  ])("%s with the account changed in another tab sends nothing", async (_, reply) => {
    const api = open([igor])
    await section()
    await signInOnAnotherTab({ ...api, getSession: authClient.getSession })
    await reply()

    await expectChangeNotice("O pedido não foi respondido.")
    expect(api.writes()).toEqual([])
  })
})
