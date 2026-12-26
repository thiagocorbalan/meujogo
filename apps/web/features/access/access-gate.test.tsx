import { groupListSchema } from "@meujogo/shared"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { ApiError, apiGet } from "../../lib/api-client"
import { authClient } from "../../lib/auth-client"
import { AccessGate } from "./access-gate"

const navigation = vi.hoisted(() => ({ pathname: "/", replace: vi.fn() }))
const router = vi.hoisted(() => ({ replace: navigation.replace }))

vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname, useRouter: () => router }))
vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))
vi.mock("../../lib/api-client", async (original) => ({ ...(await original<object>()), apiGet: vi.fn() }))

const getSession = vi.mocked(authClient.getSession) as unknown as ReturnType<typeof vi.fn>
const list = groupListSchema.parse({
  groups: [
    {
      id: "0b8f6a52-6a0e-4c0e-9d53-0d7a3a1f5b11",
      slug: "racha-do-bolinha",
      name: "Racha do Bolinha",
      role: "owner",
      emblemUrl: null,
      accentColor: null,
    },
  ],
})

let queryClient: QueryClient

function renderGate(pathname: string, gate: ReactNode) {
  navigation.pathname = pathname
  return render(<QueryClientProvider client={queryClient}>{gate}</QueryClientProvider>)
}

beforeEach(() => {
  queryClient = new QueryClient()
  getSession.mockResolvedValue({ data: { user: { id: "u1" } }, error: null })
  vi.mocked(apiGet).mockResolvedValue(list)
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

describe("AccessGate", () => {
  test("shows the spinner while the access loads", () => {
    getSession.mockReturnValue(new Promise(() => {}))
    renderGate("/g/racha-do-bolinha", <AccessGate>conteúdo</AccessGate>)

    expect(screen.getByRole("status", { name: "Carregando" })).toBeDefined()
    expect(screen.queryByText("conteúdo")).toBeNull()
  })

  test("shows the content when the person can stay", async () => {
    renderGate("/g/racha-do-bolinha", <AccessGate>conteúdo</AccessGate>)

    expect(await screen.findByText("conteúdo")).toBeDefined()
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test("RN-150: redirects without ever showing the content", async () => {
    vi.mocked(apiGet).mockResolvedValue({ groups: [] })
    const Content = vi.fn(() => "conteúdo")
    renderGate(
      "/g/racha-do-bolinha",
      <AccessGate>
        <Content />
      </AccessGate>
    )

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/welcome"))
    expect(Content).not.toHaveBeenCalled()
  })

  test("RN-150: opens the next path after sign-in", async () => {
    renderGate("/sign-in", <AccessGate next="/g/racha-do-bolinha?tab=1">conteúdo</AccessGate>)

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/g/racha-do-bolinha?tab=1"))
  })

  test("shows the failure and loads again on request", async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(new ApiError(400))
    renderGate("/g/racha-do-bolinha", <AccessGate>conteúdo</AccessGate>)

    expect(await screen.findByText("Sem conexão. Tenta de novo em instantes.")).toBeDefined()
    expect(navigation.replace).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }))

    expect(await screen.findByText("conteúdo")).toBeDefined()
  })

  test("keeps the content when a later refresh fails", async () => {
    renderGate("/g/racha-do-bolinha", <AccessGate>conteúdo</AccessGate>)
    await screen.findByText("conteúdo")

    vi.mocked(apiGet).mockRejectedValueOnce(new ApiError(400))
    await act(() => queryClient.refetchQueries({ queryKey: ["access"] }))

    expect(screen.getByText("conteúdo")).toBeDefined()
  })

  test("uses the given fallback while loading", () => {
    getSession.mockReturnValue(new Promise(() => {}))
    renderGate("/sign-in", <AccessGate fallback="abrindo">conteúdo</AccessGate>)

    expect(screen.getByText("abrindo")).toBeDefined()
  })

  test("with contentOnError, keeps the content through the failure and the refresh after it", async () => {
    getSession.mockResolvedValueOnce({ data: null, error: { status: 400 } })
    renderGate("/sign-in", <AccessGate contentOnError>formulário</AccessGate>)
    expect(await screen.findByText("formulário")).toBeDefined()

    getSession.mockReturnValue(new Promise(() => {}))
    act(() => void queryClient.refetchQueries({ queryKey: ["access"] }))

    expect(screen.getByText("formulário")).toBeDefined()
  })
})
