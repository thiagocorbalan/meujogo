import { IDBFactory } from "fake-indexeddb"
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { toast, toastFailure } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { DOUBLE_TAP_MS } from "../../lib/double-tap"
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
vi.mock("@meujogo/ui/components/ui/sonner", () => ({
  toast: { error: vi.fn(), dismiss: vi.fn() },
  toastFailure: vi.fn(),
  toastNotice: vi.fn(),
  withdrawActions: vi.fn(),
}))

const NEEDS_INTERNET = "Precisa de internet para sair da conta."

const signOut = vi.mocked(authClient.signOut) as unknown as ReturnType<typeof vi.fn>

const getSession = vi.mocked(authClient.getSession) as unknown as ReturnType<typeof vi.fn>

beforeEach(() => {
  getSession.mockResolvedValue({ data: SESSION, error: null })
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ groups: [] })))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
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

describe("with something marked that was not sent", () => {
  const owner = { accountId: SESSION.user.id, slug: "racha", sessionId: "s1", matchId: "m1" }
  const sent = vi.fn<() => Promise<Response>>()

  beforeEach(async () => {
    vi.stubGlobal("indexedDB", new IDBFactory())
    vi.stubGlobal("fetch", (input: string) => (input.includes("/matches/") ? sent() : Promise.resolve(Response.json({ groups: [] }))))
    signOut.mockResolvedValue({ data: { success: true }, error: null })
    await setActiveAccount(owner.accountId)
  })

  async function mark(count: number) {
    const queue = createDeviceCommandQueue(owner)
    for (let number = 1; number <= count; number += 1) {
      const targetId = `99999999-9999-4999-8999-00000000010${String(number)}`
      await queue.append({ command: { type: "undo", targetId }, givenAtMs: 0, givenAtWallMs: Date.now() })
    }
  }
  const leave = () => {
    renderSignedIn(<SignOutHeaderButton />)
    fireEvent.click(screen.getByRole("button", { name: "Sair" }))
  }

  test.each([
    [1, "Sair com 1 lance sem enviar?", "Ele fica guardado neste aparelho e só sobe quando você entrar de novo com esta conta."],
    [2, "Sair com 2 lances sem enviar?", "Eles ficam guardados neste aparelho e só sobem quando você entrar de novo com esta conta."],
  ])("tries to send, and asks when %s did not go", async (count, title, text) => {
    await mark(count)
    sent.mockRejectedValue(new TypeError("Failed to fetch"))
    leave()
    const question = await screen.findByRole("alertdialog", { name: title })

    expect(question.textContent).toContain(text)
    expect(sent).toHaveBeenCalled()
    expect(signOut).not.toHaveBeenCalled()
  })

  test("the second tap of the one that asked to leave does not answer, and leaving keeps on the device only what waits", async () => {
    vi.useFakeTimers({ toFake: ["Date", "performance"] })
    await mark(1)
    sent.mockRejectedValue(new TypeError("Failed to fetch"))
    const activeWhenLeaving = vi.fn()
    vi.mocked(leaveApp).mockImplementation(() => void activeAccount().then(activeWhenLeaving))
    leave()
    const question = within(await screen.findByRole("alertdialog"))
    fireEvent.click(question.getByRole("button", { name: "Sair" }))
    expect(signOut).not.toHaveBeenCalled()
    vi.advanceTimersByTime(DOUBLE_TAP_MS)
    fireEvent.click(question.getByRole("button", { name: "Sair" }))

    await waitFor(() => expect(activeWhenLeaving).toHaveBeenCalledWith(null))
    expect(await matchesWithCommands(owner.accountId, Date.now())).toEqual([owner])
  })

  test("staying leaves everything as it was", async () => {
    await mark(1)
    sent.mockRejectedValue(new TypeError("Failed to fetch"))
    leave()
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancelar" }))
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())

    expect(signOut).not.toHaveBeenCalled()
    expect(await activeAccount()).toBe(owner.accountId)
  })

  test("leaves without asking when all of it goes, or is refused", async () => {
    await mark(1)
    sent.mockImplementation(() => Promise.resolve(Response.json({ statusCode: 409, code: "not_last_event", message: "Não dá.", details: {} }, { status: 409 })))
    leave()

    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole("alertdialog")).toBeNull()
  })

  test("does not wait for more than 5 s", async () => {
    await mark(1)
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true })
    sent.mockReturnValue(new Promise(() => {}))
    leave()
    await waitFor(() => expect(sent).toHaveBeenCalled())
    await act(() => vi.advanceTimersByTimeAsync(5_000))

    expect(screen.getByRole("alertdialog", { name: "Sair com 1 lance sem enviar?" })).toBeDefined()
    vi.useRealTimers()
  })
})

test.each([
  ["there is no connection", new TypeError("Failed to fetch")],
  ["the API never answers", new DOMException("The API took too long", "TimeoutError")],
])("stays on the screen and says what it needs when %s", async (_, failure) => {
  signOut.mockRejectedValueOnce(failure)
  signOut.mockResolvedValueOnce({ data: { success: true }, error: null })
  renderSignedIn(<SignOutHeaderButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))

  await waitFor(() => expect(toastFailure).toHaveBeenCalledExactlyOnceWith(NEEDS_INTERNET, expect.anything()))
  expect(leaveApp).not.toHaveBeenCalled()
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Sair" }).disabled).toBe(false)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))
  await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
})

test("stays on the screen when the API refuses", async () => {
  signOut.mockResolvedValue({ data: null, error: { status: 500, message: "Algo deu errado do nosso lado." } })
  renderSignedIn(<SignOutHeaderButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Algo deu errado do nosso lado.", expect.anything()))
  expect(leaveApp).not.toHaveBeenCalled()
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

test("sends nothing, and says what it needs, when the account cannot be confirmed", async () => {
  getSession.mockRejectedValue(new TypeError("Failed to fetch"))
  renderSignedIn(<SignOutHeaderButton />)

  fireEvent.click(screen.getByRole("button", { name: "Sair" }))

  await waitFor(() => expect(toastFailure).toHaveBeenCalledWith(NEEDS_INTERNET, expect.anything()))
  expect(signOut).not.toHaveBeenCalled()
  expect(leaveApp).not.toHaveBeenCalled()
})
