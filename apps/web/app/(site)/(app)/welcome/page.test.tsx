import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { AccessGate } from "../../../../features/access/access-gate"
import { leaveApp } from "../../../../features/access/leave-app"
import { groupsAs, RACHA, renderSignedIn, SESSION } from "../../../../features/group-shell/testing"
import { refusal, stubApi } from "../../../../features/players/test-support"
import { authClient } from "../../../../lib/auth-client"
import Page from "./page"

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/welcome" }))
vi.mock("../../../../lib/auth-client", () => ({ authClient: { signOut: vi.fn(), getSession: vi.fn() } }))
vi.mock("../../../../features/access/leave-app", () => ({ leaveApp: vi.fn() }))

const REQUESTS = "GET /me/join-requests"
const GROUPS = "GET /groups"

beforeEach(() => {
  stubApi({ [REQUESTS]: () => Response.json({ requests: [] }) })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

test("welcomes a person without a group, with the way to create one", () => {
  renderSignedIn(<Page />)

  expect(screen.getByRole("heading", { level: 1, name: "Bora montar o seu racha?" })).toBeDefined()
  expect(screen.getByText("Crie o grupo da sua pelada ou peça o link de convite para quem organiza.")).toBeDefined()
  expect(screen.getByRole("link", { name: "Criar grupo" }).getAttribute("href")).toBe("/new-group")
})

test("tells who has an invite where to open it", async () => {
  renderSignedIn(<Page />)
  expect(screen.queryByRole("dialog")).toBeNull()

  fireEvent.click(screen.getByRole("button", { name: "Tenho um convite" }))

  const notice = within(await screen.findByRole("dialog", { name: "Tenho um convite" }))
  expect(notice.getByText("Abra o link que o organizador mandou no WhatsApp.")).toBeDefined()
  fireEvent.click(notice.getByRole("button", { name: "Fechar" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
})

test("signs out from the header", async () => {
  vi.mocked(authClient.getSession).mockResolvedValue({ data: SESSION, error: null })
  vi.mocked(authClient.signOut).mockResolvedValue({ data: { success: true }, error: null })
  renderSignedIn(<Page />)

  fireEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "Sair" }))

  await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
})

test("opens the account from the avatar of the header", () => {
  renderSignedIn(<Page />)

  fireEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "Minha conta" }))

  expect(router.push).toHaveBeenCalledWith("/account")
})

describe("requests to enter a group", () => {
  const WAITING = "Falta aprovarem sua entrada"
  const [racha, pelada] = groupsAs("player") as [ReturnType<typeof groupsAs>[number], ReturnType<typeof groupsAs>[number]]
  const requestOf = ({ id, name }: typeof racha, status: "pending" | "declined" = "pending") => ({
    groupId: id,
    status,
    group: { name, emblemUrl: null, accentColor: "#2F6FD6" },
  })
  type Requests = ReturnType<typeof requestOf>[]

  /** The app at this screen, for who is in no group until the server says so. */
  function openWelcome(requests: Requests) {
    const server = { requests, groups: [] as ReturnType<typeof groupsAs>, account: SESSION.user }
    vi.mocked(authClient.getSession).mockImplementation((() =>
      Promise.resolve({ data: { ...SESSION, user: server.account }, error: null })) as never)
    const api = stubApi({
      [REQUESTS]: () => Response.json({ requests: server.requests }),
      [GROUPS]: () => Response.json({ groups: server.groups }),
    })
    const queryClient = new QueryClient()
    render(
      <QueryClientProvider client={queryClient}>
        <AccessGate>
          <Page />
        </AccessGate>
      </QueryClientProvider>
    )
    return { api, server, queryClient }
  }

  const waiting = () => screen.findByRole("heading", { level: 2, name: WAITING })
  const names = () => screen.queryAllByRole("listitem").map((row) => row.textContent)
  const createLink = () => screen.getByRole("link", { name: "Criar grupo" })
  const reads = (api: ReturnType<typeof stubApi>, route: string) => api.reads().filter((call) => call.route === route).length
  const comeBack = () => act(async () => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })))

  test("CA8: shows the group and what is missing, above the way to create one", async () => {
    openWelcome([requestOf(racha)])

    const title = await waiting()
    expect(names()).toEqual(["RBRacha do Bolinha"])
    expect(title.compareDocumentPosition(createLink()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(createLink().getAttribute("href")).toBe("/new-group")
  })

  test("CA8: shows every request that waits, and none that was declined", async () => {
    openWelcome([requestOf(racha), requestOf(pelada), { ...requestOf(racha, "declined"), groupId: pelada.id.replace(/^5/, "6") }])

    await waiting()
    expect(names()).toEqual(["RBRacha do Bolinha", "PQPelada de quinta"])
  })

  test.each([
    ["none", []],
    ["only a declined one", [requestOf(racha, "declined")]],
  ])("with %s, is the screen as it always was", async (_, requests: Requests) => {
    const { api, queryClient } = openWelcome(requests)
    await screen.findByRole("link", { name: "Criar grupo" })
    const before = document.body.innerHTML

    await waitFor(() => expect(reads(api, REQUESTS)).toBe(1))
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))

    expect(screen.queryByText(WAITING)).toBeNull()
    expect(document.body.innerHTML).toBe(before)
  })

  test("CA9: a failed or slow reading does not hold the screen", async () => {
    const { api } = openWelcome([])
    api.handlers[REQUESTS] = () => refusal(400, "bad_request", "O pedido veio com dados inválidos.")

    expect(await screen.findByRole("link", { name: "Criar grupo" })).toBeDefined()
    await waitFor(() => expect(reads(api, REQUESTS)).toBe(1))
    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.queryByRole("status")).toBeNull()
    expect(createLink()).toBeDefined()
  })

  test("CA9: approved while it is open, goes to the group on coming back to the tab", async () => {
    const { server } = openWelcome([requestOf(racha)])
    await waiting()

    server.requests = []
    server.groups = [racha]
    await comeBack()

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/g/${RACHA}`))
  })

  test("CA9: approved between two visits to the screen, goes to the group too", async () => {
    const { server, queryClient } = openWelcome([requestOf(racha)])
    await waiting()
    cleanup()
    server.requests = []
    server.groups = [racha]
    render(
      <QueryClientProvider client={queryClient}>
        <AccessGate>
          <Page />
        </AccessGate>
      </QueryClientProvider>
    )

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/g/${RACHA}`))
  })

  test("CA9: declined while it is open, the request goes away and the screen stays", async () => {
    const { api, server } = openWelcome([requestOf(racha)])
    await waiting()
    const accessBefore = reads(api, GROUPS)

    server.requests = [requestOf(racha, "declined")]
    await comeBack()

    await waitFor(() => expect(screen.queryByText(WAITING)).toBeNull())
    await waitFor(() => expect(reads(api, GROUPS)).toBe(accessBefore + 1))
    expect(createLink()).toBeDefined()
    expect(router.replace).not.toHaveBeenCalled()
  })

  test("a request that still waits does not read the access again", async () => {
    const { api } = openWelcome([requestOf(racha)])
    await waiting()
    const accessBefore = reads(api, GROUPS)

    await comeBack()

    await waitFor(() => expect(reads(api, REQUESTS)).toBe(2))
    expect(reads(api, GROUPS)).toBe(accessBefore)
    expect(names()).toEqual(["RBRacha do Bolinha"])
  })

  test("CA8: another account that signs in never sees the request of the one before", async () => {
    const { api, server } = openWelcome([requestOf(racha)])
    await waiting()

    server.account = { ...SESSION.user, id: "u2", email: "outra@email.com" }
    api.handlers[REQUESTS] = () => new Promise(() => {})
    await comeBack()

    await waitFor(() => expect(screen.queryByText(WAITING)).toBeNull())
    expect(await screen.findByRole("link", { name: "Criar grupo" })).toBeDefined()
    expect(document.body.textContent).not.toContain("Racha do Bolinha")
  })
})
