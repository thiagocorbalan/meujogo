import { groupListSchema } from "@meujogo/shared"
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query"
import { Toaster, toast } from "@meujogo/ui/components/ui/sonner"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { ApiError, apiGet } from "../../lib/api-client"
import { authClient } from "../../lib/auth-client"
import { createQueryClient } from "../../lib/query-client"
import { readPendingCode, savePendingCode } from "../sign-in/pending-code"
import { AccessGate } from "./access-gate"
import { confirmAccount } from "./access-query"
import { saveLastGroup } from "./last-group"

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
  // Sonner reads the system theme.
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never
  queryClient = createQueryClient()
  getSession.mockResolvedValue({ data: { user: { id: "u1" } }, error: null })
  vi.mocked(apiGet).mockResolvedValue(list)
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.resetAllMocks()
  localStorage.clear()
  window.history.replaceState(null, "", "/")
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

  test("RN-150: asks for sign-in and keeps the whole address, except the fragment", async () => {
    getSession.mockResolvedValue({ data: null, error: null })
    window.history.replaceState(null, "", "/g/racha-do-bolinha/manage/players/new?batch#lista")
    renderGate("/g/racha-do-bolinha/manage/players/new", <AccessGate>conteúdo</AccessGate>)

    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith(
        "/sign-in?next=%2Fg%2Fracha-do-bolinha%2Fmanage%2Fplayers%2Fnew%3Fbatch"
      )
    )
  })

  test("opens the last used group", async () => {
    const [first] = list.groups
    vi.mocked(apiGet).mockResolvedValue({ groups: [first, { ...first, id: "5d2c9a34-1f7b-4e58-8a46-7f0e2b9c6d22", slug: "pelada-de-quinta" }] })
    saveLastGroup("5d2c9a34-1f7b-4e58-8a46-7f0e2b9c6d22")
    renderGate("/", <AccessGate />)

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/g/pelada-de-quinta"))
  })

  test("asks to try again when the API never answers", async () => {
    getSession.mockRejectedValue(new DOMException("The API took too long", "TimeoutError"))
    renderGate("/g/racha-do-bolinha", <AccessGate>conteúdo</AccessGate>)

    expect(await screen.findByRole("button", { name: "Tentar de novo" })).toBeDefined()
    expect(getSession).toHaveBeenCalledTimes(1)
  })

  test("forgets the code request of whoever got in, with Google included", async () => {
    savePendingCode({ email: "rodrigo@email.com", requestedAt: 1 })
    renderGate("/sign-in", <AccessGate>conteúdo</AccessGate>)

    await waitFor(() => expect(navigation.replace).toHaveBeenCalled())
    expect(readPendingCode()).toBeNull()
  })

  test("keeps the code request while the person is signed out", async () => {
    getSession.mockResolvedValue({ data: null, error: null })
    savePendingCode({ email: "rodrigo@email.com", requestedAt: 1 })
    renderGate("/sign-in", <AccessGate>formulário</AccessGate>)

    await screen.findByText("formulário")
    expect(readPendingCode()).not.toBeNull()
    sessionStorage.clear()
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

  describe("when somebody else signs in with the same browser", () => {
    const GROUP_KEY = ["groups", "racha-do-bolinha"]
    const as = (email: string | null) =>
      getSession.mockResolvedValue({ data: email ? { user: { id: email, name: "", email } } : null, error: null })
    const readAgain = () => act(() => queryClient.refetchQueries({ queryKey: ["access"] }))
    const comeBackToTheTab = () => act(async () => void document.dispatchEvent(new Event("visibilitychange")))

    /** A screen of the first account, with something typed and something read from the API. */
    async function openForm() {
      as("rodrigo@example.com")
      renderGate("/g/racha-do-bolinha", <AccessGate><input aria-label="Nome" /></AccessGate>)
      fireEvent.change(await screen.findByLabelText("Nome"), { target: { value: "Dudu" } })
      queryClient.setQueryData(GROUP_KEY, { name: "Racha do Bolinha" })
    }
    const typed = () => screen.getByLabelText<HTMLInputElement>("Nome").value

    test("drops what the first one typed and read", async () => {
      await openForm()

      as("marta@example.com")
      await readAgain()

      await waitFor(() => expect(typed()).toBe(""))
      expect(queryClient.getQueryData(GROUP_KEY)).toBeUndefined()
    })

    test("takes away the notices of the first one, and keeps the one that tells why the screen changed", async () => {
      await openForm()
      render(<Toaster />)
      act(() => void toast.error("Dudu já está no grupo."))
      await screen.findByText("Dudu já está no grupo.")
      const write = queryClient.getMutationCache().build(queryClient, {
        mutationFn: () => confirmAccount(queryClient, "rodrigo@example.com", "O jogo não foi marcado."),
      })

      as("marta@example.com")
      await act(() => write.execute(undefined).catch(() => {}))

      await waitFor(() => expect(typed()).toBe(""))
      await waitFor(() => expect(screen.queryByText(/Dudu/)).toBeNull())
      expect(screen.getByText("Outra conta entrou neste navegador. O jogo não foi marcado.")).toBeDefined()
      expect(document.body.textContent).not.toMatch(/rodrigo|Rodrigo/)
    })

    test("notices it as soon as the tab is back, without waiting for the access to be old", async () => {
      await openForm()
      as("marta@example.com")

      await comeBackToTheTab()

      await waitFor(() => expect(typed()).toBe(""))
      expect(queryClient.getQueryData(GROUP_KEY)).toBeUndefined()
    })

    test("drops the data also when the first one had signed out before", async () => {
      await openForm()
      as(null)
      await readAgain()

      as("marta@example.com")
      await readAgain()

      expect(queryClient.getQueryData(GROUP_KEY)).toBeUndefined()
    })

    test("keeps everything when it is the same account again", async () => {
      await openForm()

      await readAgain()
      await comeBackToTheTab()

      expect(typed()).toBe("Dudu")
      expect(queryClient.getQueryData(GROUP_KEY)).toBeDefined()
    })

    test.each([
      ["there is no session yet", () => as(null)],
      ["the session answers a failure", () => getSession.mockResolvedValue({ data: null, error: { status: 500 } })],
      ["the session is refused for too many calls", () => getSession.mockResolvedValue({ data: null, error: { status: 429 } })],
      ["the session cannot be reached", () => getSession.mockRejectedValue(new TypeError("Failed to fetch"))],
    ])("keeps the screen when the tab is back and %s", async (_, change) => {
      await openForm()
      change()

      await comeBackToTheTab()

      expect(typed()).toBe("Dudu")
      expect(navigation.replace).not.toHaveBeenCalled()
    })
  })

  describe("restored by the browser from its page cache", () => {
    test("drops the group data of whoever had left", async () => {
      await openAccount()
      queryClient.setQueryData(["groups", "racha-do-bolinha"], { name: "Racha do Bolinha" })

      go("pagehide")
      go("pageshow")

      await screen.findByText("conteúdo")
      expect(queryClient.getQueryData(["groups", "racha-do-bolinha"])).toBeUndefined()
    })

    const go = (type: "pagehide" | "pageshow", persisted = true) =>
      act(() => void window.dispatchEvent(new PageTransitionEvent(type, { persisted })))

    async function openAccount() {
      const shown = vi.fn()
      const Content = () => {
        shown()
        return "conteúdo"
      }
      renderGate("/g/racha-do-bolinha", <AccessGate><Content /></AccessGate>)
      await screen.findByText("conteúdo")
      shown.mockClear()
      return shown
    }

    test("is stored without the content and never shows it again after sign-out", async () => {
      const shown = await openAccount()

      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }))
      expect(document.body.textContent).not.toContain("conteúdo")

      getSession.mockResolvedValue({ data: null, error: null })
      go("pageshow")

      await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/sign-in?next=%2Fg%2Fracha-do-bolinha"))
      expect(shown).not.toHaveBeenCalled()
    })

    test("hides the content when only the return is announced", async () => {
      await openAccount()
      getSession.mockReturnValue(new Promise(() => {}))

      go("pageshow")

      expect(screen.queryByText("conteúdo")).toBeNull()
    })

    test("shows the content again when the session is still there", async () => {
      await openAccount()
      getSession.mockClear()
      go("pagehide")
      go("pageshow")

      expect(await screen.findByText("conteúdo")).toBeDefined()
      expect(getSession).toHaveBeenCalledTimes(1)
    })

    test("shows the failure, and not the old content, when the check fails", async () => {
      const shown = await openAccount()
      vi.mocked(apiGet).mockRejectedValue(new ApiError(400))
      go("pagehide")
      go("pageshow")

      expect(await screen.findByText("Sem conexão. Tenta de novo em instantes.")).toBeDefined()
      expect(shown).not.toHaveBeenCalled()
    })

    test("keeps a signed-out form on screen and checks the access behind it", async () => {
      getSession.mockResolvedValue({ data: null, error: null })
      renderGate("/sign-in", <AccessGate>formulário</AccessGate>)
      await screen.findByText("formulário")
      getSession.mockResolvedValue({ data: { user: { id: "u1" } }, error: null })

      go("pagehide")
      go("pageshow")

      expect(screen.getByText("formulário")).toBeDefined()
      await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/g/racha-do-bolinha"))
    })

    test("does nothing on an ordinary page load", async () => {
      await openAccount()
      getSession.mockClear()

      go("pageshow", false)

      expect(screen.getByText("conteúdo")).toBeDefined()
      expect(getSession).not.toHaveBeenCalled()
    })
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
