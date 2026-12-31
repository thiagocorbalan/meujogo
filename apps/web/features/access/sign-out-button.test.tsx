import { IDBFactory } from "fake-indexeddb"
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { toast, toastRetry } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { authClient } from "../../lib/auth-client"
import { renderSignedIn, SESSION } from "../group-shell/testing"
import { createDeviceCommandQueue, matchesWithCommands } from "../match/adapters/device-command-queue"
import { activeAccount, setActiveAccount } from "../match/adapters/device-snapshots"
import { readPendingCode, savePendingCode } from "../sign-in/pending-code"
import { readLastGroup, saveLastGroup } from "./last-group"
import { leaveApp } from "./leave-app"
import { SignOutHeaderButton } from "./sign-out-button"
import { OTHER_SESSION, settle } from "./test-support"

vi.mock("../../lib/auth-client", () => ({ authClient: { signOut: vi.fn(), getSession: vi.fn() } }))
vi.mock("./leave-app", () => ({ leaveApp: vi.fn() }))
vi.mock("@meujogo/ui/components/ui/sonner", () => ({ toast: { error: vi.fn() }, toastRetry: vi.fn() }))

const signOut = vi.mocked(authClient.signOut) as unknown as ReturnType<typeof vi.fn>

const getSession = vi.mocked(authClient.getSession) as unknown as ReturnType<typeof vi.fn>

beforeEach(() => {
  getSession.mockResolvedValue({ data: SESSION, error: null })
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ groups: [] })))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

test("ends the session, forgets the code request and the last group, and only then leaves the app", async () => {
  let finish: (result: unknown) => void = () => {}
  signOut.mockReturnValue(new Promise((resolve) => (finish = resolve)))
  saveLastGroup("racha-do-bolinha")
  renderSignedIn(<SignOutHeaderButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))
  await waitFor(() => expect(signOut).toHaveBeenCalled())
  expect(leaveApp).not.toHaveBeenCalled()
  savePendingCode({ email: "rodrigo@email.com", requestedAt: 1 })
  finish({ data: { success: true }, error: null })

  await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
  expect(readPendingCode()).toBeNull()
  expect(readLastGroup()).toBeNull()
})

test("leaves on the device only what waits to be sent", async () => {
  vi.stubGlobal("indexedDB", new IDBFactory())
  const owner = { accountId: SESSION.user.id, slug: "racha", sessionId: "s1", matchId: "m1" }
  await createDeviceCommandQueue(owner).append({ command: { type: "undo", targetId: "99999999-9999-4999-8999-000000000101" }, givenAtMs: 0, givenAtWallMs: Date.now() })
  await setActiveAccount(owner.accountId)
  signOut.mockResolvedValue({ data: { success: true }, error: null })
  const activeWhenLeaving = vi.fn()
  vi.mocked(leaveApp).mockImplementation(() => void activeAccount().then(activeWhenLeaving))
  renderSignedIn(<SignOutHeaderButton />)
  fireEvent.click(screen.getByRole("button", { name: "Sair" }))

  await waitFor(() => expect(activeWhenLeaving).toHaveBeenCalledWith(null))
  expect(await matchesWithCommands(owner.accountId, Date.now())).toEqual([owner])
})

test.each([
  ["there is no connection", new TypeError("Failed to fetch")],
  ["the API never answers", new DOMException("The API took too long", "TimeoutError")],
])("stays on the screen and offers another try when %s", async (_, failure) => {
  signOut.mockRejectedValueOnce(failure)
  signOut.mockResolvedValueOnce({ data: { success: true }, error: null })
  renderSignedIn(<SignOutHeaderButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))

  await waitFor(() => expect(toastRetry).toHaveBeenCalledTimes(1))
  const [text, retry] = vi.mocked(toastRetry).mock.calls[0]!
  expect(text).toBe("Sem conexão. Tenta de novo em instantes.")
  expect(leaveApp).not.toHaveBeenCalled()
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Sair" }).disabled).toBe(false)

  act(() => retry())
  await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
})

test("stays on the screen when the API refuses", async () => {
  signOut.mockResolvedValue({ data: null, error: { status: 500, message: "Algo deu errado do nosso lado." } })
  renderSignedIn(<SignOutHeaderButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Algo deu errado do nosso lado."))
  expect(leaveApp).not.toHaveBeenCalled()
})

test("offers no new try for a refusal, whatever its text", async () => {
  signOut.mockResolvedValue({ data: null, error: { status: 429, message: "Sem conexão. Tenta de novo em instantes." } })
  renderSignedIn(<SignOutHeaderButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Sem conexão. Tenta de novo em instantes."))
  expect(toastRetry).not.toHaveBeenCalled()
})

test("does not end the session of another account that signed in on another tab", async () => {
  getSession.mockResolvedValue(OTHER_SESSION)
  renderSignedIn(<SignOutHeaderButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))

  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      "Outra conta entrou neste navegador. A sessão dela continua aberta.",
      expect.anything()
    )
  )
  await act(settle)
  expect(signOut).not.toHaveBeenCalled()
  expect(leaveApp).not.toHaveBeenCalled()
  expect(toast.error).toHaveBeenCalledTimes(1)
})

test("leaves at once when the session was already over", async () => {
  getSession.mockResolvedValue({ data: null, error: null })
  renderSignedIn(<SignOutHeaderButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))

  await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
  expect(signOut).not.toHaveBeenCalled()
})

test("sends nothing, and offers another try, when the account cannot be confirmed", async () => {
  getSession.mockRejectedValue(new TypeError("Failed to fetch"))
  renderSignedIn(<SignOutHeaderButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))

  await waitFor(() =>
    expect(toastRetry).toHaveBeenCalledWith("Sem conexão. Tenta de novo em instantes.", expect.any(Function))
  )
  expect(signOut).not.toHaveBeenCalled()
  expect(leaveApp).not.toHaveBeenCalled()
})
