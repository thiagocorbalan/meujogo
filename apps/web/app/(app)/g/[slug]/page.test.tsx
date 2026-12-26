import { groupListSchema } from "@meujogo/shared"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import Page from "./page"

const params = vi.hoisted(() => ({ slug: "" }))

vi.mock("next/navigation", () => ({ useParams: () => params }))
vi.mock("../../../../lib/auth-client", () => ({ authClient: {} }))

const { groups } = groupListSchema.parse({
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

function renderGroup(slug: string) {
  params.slug = slug
  const queryClient = new QueryClient()
  queryClient.setQueryData(["access"], { status: "signed_in", groups })
  render(
    <QueryClientProvider client={queryClient}>
      <Page />
    </QueryClientProvider>
  )
}

afterEach(cleanup)

test("shows the group name and the way out", () => {
  renderGroup("racha-do-bolinha")

  expect(screen.getByRole("heading", { level: 1, name: "Racha do Bolinha" })).toBeDefined()
  expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Sair"])
})

test("says the group is unavailable when the person is not in it", () => {
  renderGroup("de-outra-pessoa")

  expect(screen.getByRole("heading", { level: 1, name: "Este grupo está indisponível." })).toBeDefined()
  expect(screen.getByRole("link", { name: "Ver meus grupos" }).getAttribute("href")).toBe("/")
  expect(screen.queryByText("Racha do Bolinha")).toBeNull()
})
