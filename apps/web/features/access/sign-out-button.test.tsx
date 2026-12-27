import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, expect, test, vi } from "vitest"
import { authClient } from "../../lib/auth-client"
import { readPendingCode, savePendingCode } from "../sign-in/pending-code"
import { readLastGroup, saveLastGroup } from "./last-group"
import { leaveApp } from "./leave-app"
import { SignOutHeaderButton } from "./sign-out-button"

vi.mock("../../lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }))
vi.mock("./leave-app", () => ({ leaveApp: vi.fn() }))
vi.mock("@meujogo/ui/components/ui/sonner", () => ({ toast: { error: vi.fn() } }))

const signOut = vi.mocked(authClient.signOut) as unknown as ReturnType<typeof vi.fn>

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

test("ends the session, forgets the code request and the last group, and only then leaves the app", async () => {
  let finish: (result: unknown) => void = () => {}
  signOut.mockReturnValue(new Promise((resolve) => (finish = resolve)))
  saveLastGroup("racha-do-bolinha")
  render(<SignOutHeaderButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))
  expect(leaveApp).not.toHaveBeenCalled()
  savePendingCode({ email: "rodrigo@email.com", requestedAt: 1 })
  finish({ data: { success: true }, error: null })

  await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
  expect(readPendingCode()).toBeNull()
  expect(readLastGroup()).toBeNull()
})

test.each([
  ["there is no connection", new TypeError("Failed to fetch")],
  ["the API never answers", new DOMException("The API took too long", "TimeoutError")],
])("stays on the screen and offers another try when %s", async (_, failure) => {
  signOut.mockRejectedValueOnce(failure)
  signOut.mockResolvedValueOnce({ data: { success: true }, error: null })
  render(<SignOutHeaderButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
  const [text, options] = vi.mocked(toast.error).mock.calls[0]
  const retry = options?.action as { label: string; onClick: () => void }
  expect(text).toBe("Sem conexão. Tenta de novo em instantes.")
  expect(retry.label).toBe("Tentar de novo")
  expect(leaveApp).not.toHaveBeenCalled()
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Sair" }).disabled).toBe(false)

  act(() => retry.onClick())
  await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
})

test("stays on the screen when the API refuses", async () => {
  signOut.mockResolvedValue({ data: null, error: { status: 500, message: "Algo deu errado do nosso lado." } })
  render(<SignOutHeaderButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Algo deu errado do nosso lado."))
  expect(leaveApp).not.toHaveBeenCalled()
})

test("offers no new try for a refusal, whatever its text", async () => {
  signOut.mockResolvedValue({ data: null, error: { status: 429, message: "Sem conexão. Tenta de novo em instantes." } })
  render(<SignOutHeaderButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Sem conexão. Tenta de novo em instantes."))
})
