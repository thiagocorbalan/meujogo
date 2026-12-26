import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, expect, test, vi } from "vitest"
import { authClient } from "../../lib/auth-client"
import { readPendingCode, savePendingCode } from "../sign-in/pending-code"
import { leaveApp } from "./leave-app"
import { SignOutButton } from "./sign-out-button"

vi.mock("../../lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }))
vi.mock("./leave-app", () => ({ leaveApp: vi.fn() }))
vi.mock("@meujogo/ui/components/ui/sonner", () => ({ toast: { error: vi.fn() } }))

const signOut = vi.mocked(authClient.signOut) as unknown as ReturnType<typeof vi.fn>

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

test("ends the session, forgets the code request and only then leaves the app", async () => {
  let finish: (result: unknown) => void = () => {}
  signOut.mockReturnValue(new Promise((resolve) => (finish = resolve)))
  render(<SignOutButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))
  expect(leaveApp).not.toHaveBeenCalled()
  savePendingCode({ email: "rodrigo@email.com", requestedAt: 1 })
  finish({ data: { success: true }, error: null })

  await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
  expect(readPendingCode()).toBeNull()
})

test("stays on the screen and says so when there is no connection", async () => {
  signOut.mockRejectedValue(new TypeError("Failed to fetch"))
  render(<SignOutButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Sem conexão. Tenta de novo em instantes."))
  expect(leaveApp).not.toHaveBeenCalled()
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Sair" }).disabled).toBe(false)
})

test("stays on the screen when the API refuses", async () => {
  signOut.mockResolvedValue({ data: null, error: { status: 500, message: "Algo deu errado do nosso lado." } })
  render(<SignOutButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Algo deu errado do nosso lado."))
  expect(leaveApp).not.toHaveBeenCalled()
})
