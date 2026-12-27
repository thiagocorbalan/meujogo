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
  accountName: "Caio",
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
  renderInGroup(<MembersScreen />, role)
  return api
}

const section = () => screen.findByRole("region", { name: "Pedidos pendentes" })
const press = async (name: string) => {
  const button = await screen.findByRole("button", { name })
  button.focus()
  fireEvent.click(button)
}
const count = (api: ReturnType<typeof stubApi>, route: string) => api.reads().filter((call) => call.route === route).length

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
    api.handlers[LIST] = () => Response.json({ requests: waiting })
    await press("Tentar de novo")

    expect(await section()).toBeDefined()
  })
})

describe("CA7: answering", () => {
  test("approving takes the request away and reads the members again", async () => {
    const api = open([igor, newcomer])
    await press("Aprovar Igor")

    expect(await screen.findByText("Igor aprovado.")).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("button", { name: "Aprovar Igor" })).toBeNull())
    expect(screen.getByRole("button", { name: "Aprovar Caio" })).toBeDefined()
    await waitFor(() => expect(count(api, `GET ${MEMBERS_PATH}`)).toBe(2))
    expect(document.activeElement).toBe(await section())
  })

  test("declining the last one takes the section away", async () => {
    const api = open([igor])
    await press("Recusar Igor")

    expect(await screen.findByText("Pedido de Igor recusado.")).toBeDefined()
    await waitFor(() => expect(screen.queryByText("Pendentes")).toBeNull())
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
    expect(api.writes().map(({ route }) => route)).toEqual([DECLINE])
  })

  test("two taps answer once", async () => {
    const api = open([igor], { [APPROVE]: () => new Promise(() => {}) })
    const approve = await screen.findByRole("button", { name: "Aprovar Igor" })
    const decline = screen.getByRole("button", { name: "Recusar Igor" })
    act(() => {
      approve.click()
      decline.click()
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
    expect(screen.queryByText("Igor aprovado.")).toBeNull()
  })

  test("without a connection, the request stays to try again", async () => {
    open([igor], { [APPROVE]: () => Promise.reject(new TypeError("Failed to fetch")) })
    await press("Aprovar Igor")

    expect((await screen.findByRole("alert")).textContent).toBe("Sem conexão. Tenta de novo em instantes.")
    expect(screen.getByRole("button", { name: "Aprovar Igor" })).toBeDefined()
  })

  test("an account changed in another tab sends nothing", async () => {
    const api = open([igor])
    await section()
    const other = { ...SESSION, user: { ...SESSION.user, email: "bia@email.com" } }
    vi.mocked(authClient.getSession).mockResolvedValue({ data: other, error: null })
    await press("Aprovar Igor")

    await waitFor(() => expect(count(api, "GET /groups")).toBeGreaterThan(0))
    expect(api.writes()).toEqual([])
  })
})
