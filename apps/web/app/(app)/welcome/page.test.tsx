import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { leaveApp } from "../../../features/access/leave-app"
import { renderSignedIn } from "../../../features/group-shell/testing"
import { authClient } from "../../../lib/auth-client"
import Page from "./page"

const router = vi.hoisted(() => ({ push: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => router }))
vi.mock("../../../lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }))
vi.mock("../../../features/access/leave-app", () => ({ leaveApp: vi.fn() }))

afterEach(() => {
  cleanup()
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
