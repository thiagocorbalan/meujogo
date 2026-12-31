import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import Page from "./page"

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }))

vi.mock("next/navigation", () => ({ usePathname: () => "/sign-in", useRouter: () => router }))
vi.mock("../../../lib/auth-client", () => ({ authClient: { getSession: () => new Promise(() => {}) } }))

async function renderPage(query: Record<string, string>, access?: object) {
  window.history.replaceState(null, "", `/sign-in?${new URLSearchParams(query)}`)
  const queryClient = new QueryClient()
  if (access) queryClient.setQueryData(["access"], access)
  const page = await Page({ params: Promise.resolve({}), searchParams: Promise.resolve(query) })
  return render(<QueryClientProvider client={queryClient}>{page}</QueryClientProvider>)
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

test("shows the brand and the spinner while the session loads", async () => {
  await renderPage({})

  expect(screen.getByRole("img", { name: "Meu Jogo" })).toBeDefined()
  expect(screen.getByRole("status", { name: "Carregando" })).toBeDefined()
  expect(screen.queryByRole("textbox")).toBeNull()
})

test("never shows the error value of the URL", async () => {
  const { container } = await renderPage({ error: "conta_do_joao" }, { status: "signed_out" })

  expect(screen.getByRole("alert").textContent).toBe("Não deu para entrar com o Google. Tenta de novo.")
  expect(container.innerHTML).not.toContain("conta_do_joao")
})

test.each([
  ["/welcome?a=1", "/welcome?a=1"],
  ["https://mal.com", "/welcome"],
])("RN-150: a signed-in person with next=%s goes to %s", async (next, destination) => {
  await renderPage({ next }, {
    status: "signed_in",
    account: { id: "u1", name: "Rodrigo", email: "rodrigo@email.com", image: null },
    groups: [],
  })

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith(destination))
})

test("the invite comes before the last group and before having none", async () => {
  await renderPage({ invite: "abc" }, {
    status: "signed_in",
    account: { id: "u1", name: "Rodrigo", email: "rodrigo@email.com", image: null },
    groups: [],
  })

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/invite/abc"))
})
