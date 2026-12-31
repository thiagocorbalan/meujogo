import { StrictMode } from "react"
import { groupListSchema } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import Page from "../../app/(site)/sign-in/code/page"
import { ApiError, apiGet } from "../../lib/api-client"
import { authClient } from "../../lib/auth-client"
import { readPendingCode, savePendingCode } from "./pending-code"

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))

vi.mock("next/navigation", () => ({ usePathname: () => "/sign-in/code", useRouter: () => router }))
vi.mock("../../lib/auth-client", () => ({
  authClient: {
    getSession: vi.fn(),
    signIn: { emailOtp: vi.fn() },
    emailOtp: { sendVerificationOtp: vi.fn() },
  },
}))
vi.mock("../../lib/api-client", async (original) => ({ ...(await original<object>()), apiGet: vi.fn() }))
vi.mock("@meujogo/ui/components/ui/sonner", () => ({ toast: { success: vi.fn() } }))

type Mock = ReturnType<typeof vi.fn>
const getSession = authClient.getSession as unknown as Mock
const checkCode = authClient.signIn.emailOtp as unknown as Mock
const sendCode = authClient.emailOtp.sendVerificationOtp as unknown as Mock

const EMAIL = "rodrigo@email.com"
const SESSION = { data: { user: { id: "u1" } }, error: null }
const OK = { data: { success: true }, error: null }
const refusal = (code: string, message = "Texto da API.") => ({ data: null, error: { status: 400, code, message } })
const never = () => new Promise(() => {})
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

const boxes = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Código de 6 dígitos" })
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name })
const type = (code: string) => fireEvent.change(boxes(), { target: { value: code } })

async function openScreen({ next }: { next?: string } = {}) {
  const queryClient = new QueryClient()
  queryClient.setQueryData(["access"], { status: "signed_out" })
  const page = await Page({ params: Promise.resolve({}), searchParams: Promise.resolve(next ? { next } : {}) })
  const view = render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>{page}</QueryClientProvider>
    </StrictMode>
  )
  return { ...view, queryClient }
}

beforeEach(() => {
  savePendingCode({ email: EMAIL, requestedAt: Date.now() })
  getSession.mockResolvedValue(SESSION)
  vi.mocked(apiGet).mockResolvedValue(list)
  checkCode.mockResolvedValue(OK)
  sendCode.mockResolvedValue(OK)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  sessionStorage.clear()
  vi.resetAllMocks()
})

describe("opening", () => {
  test("shows the copy with the e-mail and focuses the boxes", async () => {
    await openScreen()

    expect(screen.getByRole("heading", { level: 1, name: "Confere seu e-mail" })).toBeDefined()
    expect(document.body.textContent).toContain("Mandamos um código de 6 dígitos para rodrigo@email.com.")
    expect(document.activeElement).toBe(boxes())
  })

  test("goes to sign-in with the next path when no code was asked for", async () => {
    sessionStorage.clear()
    await openScreen({ next: "/g/racha" })

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/sign-in?next=%2Fg%2Fracha"))
    expect(screen.queryByRole("textbox")).toBeNull()
  })

  test.each(["Voltar", "Trocar e-mail"])("%s goes to sign-in and keeps the next path and the e-mail", async (name) => {
    await openScreen({ next: "/g/racha" })

    fireEvent.click(button(name))

    expect(router.push).toHaveBeenCalledWith("/sign-in?next=%2Fg%2Fracha")
    expect(readPendingCode()?.email).toBe(EMAIL)
  })
})

describe("RN-150: checking the code", () => {
  test("sends the code once when the sixth digit arrives", async () => {
    checkCode.mockImplementation(never)
    await openScreen()

    type("12345")
    expect(checkCode).not.toHaveBeenCalled()
    type("123456")

    await waitFor(() => expect(checkCode).toHaveBeenCalledWith({ email: EMAIL, otp: "123456" }))
    expect(checkCode).toHaveBeenCalledTimes(1)
  })

  test("sends a pasted code with a space", async () => {
    checkCode.mockImplementation(never)
    await openScreen()

    fireEvent.paste(boxes(), { clipboardData: { getData: () => "123 456" } })

    await waitFor(() => expect(checkCode).toHaveBeenCalledWith({ email: EMAIL, otp: "123456" }))
  })

  test("swaps the support text for the spinner and locks the screen while checking", async () => {
    checkCode.mockImplementation(never)
    await openScreen()

    type("123456")

    expect(await screen.findByRole("status", { name: "Carregando" })).toBeDefined()
    expect(document.body.textContent).not.toContain("Mandamos um código")
    expect(boxes().disabled).toBe(true)
  })

  test("goes to the group and forgets the request when the code is right", async () => {
    await openScreen()

    type("123456")

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/g/racha-do-bolinha"))
    expect(readPendingCode()).toBeNull()
  })

  test("goes to welcome when the person has no group", async () => {
    vi.mocked(apiGet).mockResolvedValue({ groups: [] })
    await openScreen()

    type("123456")

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/welcome"))
  })

  test("goes to the next path when there is one", async () => {
    await openScreen({ next: "/g/racha-do-bolinha?tab=1" })

    type("123456")

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/g/racha-do-bolinha?tab=1"))
  })

  test("clears the boxes and gives the focus back when the code is wrong", async () => {
    checkCode.mockResolvedValue(refusal("invalid_sign_in_code"))
    await openScreen()

    type("123456")

    expect((await screen.findByRole("alert")).textContent).toBe("Código errado. Confere e digita de novo.")
    expect(boxes().getAttribute("aria-invalid")).toBe("true")
    expect(boxes().value).toBe("")
    expect(boxes().disabled).toBe(false)
    expect(document.activeElement).toBe(boxes())

    // input-otp replays an `input` event for a few milliseconds after the value changes.
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
    expect(screen.getByRole("alert")).toBeDefined()

    type("1")
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test.each(["sign_in_code_expired", "too_many_sign_in_attempts"])(
    "locks the boxes and offers another code on %s",
    async (code) => {
      checkCode.mockResolvedValue(refusal(code))
      await openScreen()

      type("123456")

      expect((await screen.findByRole("alert")).textContent).toBe("Esse código venceu. Pede outro.")
      expect(boxes().disabled).toBe(true)
      expect(document.activeElement).toBe(button("Enviar outro código"))
      expect(screen.queryByRole("button", { name: /Reenviar/ })).toBeNull()
    }
  )

  test("RN-210: shows a banned account with the text of the sign-in screen", async () => {
    checkCode.mockResolvedValue(refusal("BANNED_USER"))
    await openScreen()

    type("123456")

    expect((await screen.findByRole("alert")).textContent).toBe("Esta conta não pode entrar no Meu Jogo.")
    expect(boxes().disabled).toBe(true)
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull()
  })

  test("shows the message of the API and lets the person type again", async () => {
    checkCode.mockResolvedValue(refusal("rate_limited", "Espere um pouco."))
    await openScreen()

    type("123456")

    expect((await screen.findByRole("alert")).textContent).toBe("Espere um pouco.")
    expect(boxes().value).toBe("")
    expect(document.activeElement).toBe(boxes())
  })

  test("sends the same code again after a network failure", async () => {
    checkCode.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    await openScreen()
    type("123456")

    expect((await screen.findByRole("alert")).textContent).toBe("Sem conexão. Tenta de novo em instantes.")
    expect(boxes().value).toBe("123456")
    expect(boxes().getAttribute("aria-invalid")).toBeNull()
    fireEvent.click(button("Tentar de novo"))

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/g/racha-do-bolinha"))
    expect(checkCode.mock.calls).toEqual([[{ email: EMAIL, otp: "123456" }], [{ email: EMAIL, otp: "123456" }]])
  })
})

test("RN-150: a check of the access that started before the sign-in does not count", async () => {
  const { queryClient } = await openScreen()
  let answerOldRead: (session: unknown) => void = () => {}
  getSession.mockReturnValueOnce(new Promise((resolve) => (answerOldRead = resolve)))
  act(() => void queryClient.refetchQueries({ queryKey: ["access"] }))
  await waitFor(() => expect(getSession).toHaveBeenCalledTimes(1))

  type("123456")
  await waitFor(() => expect(readPendingCode()).toBeNull())
  await act(async () => answerOldRead({ data: null, error: null }))

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/g/racha-do-bolinha"))
  expect(screen.queryByRole("alert")).toBeNull()
})

describe("right code, access not loaded", () => {
  test("only loads the access again, because the code is already used", async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(new ApiError(400))
    await openScreen()
    type("123456")

    expect((await screen.findByRole("alert")).textContent).toBe("Sem conexão. Tenta de novo em instantes.")
    expect(boxes().disabled).toBe(true)
    expect(screen.queryByRole("button", { name: /Reenviar/ })).toBeNull()
    fireEvent.click(button("Tentar de novo"))

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/g/racha-do-bolinha"))
    expect(checkCode).toHaveBeenCalledTimes(1)
  })

  test("does not get stuck when the browser dropped the session cookie", async () => {
    getSession.mockResolvedValue({ data: null, error: null })
    await openScreen()

    type("123456")

    expect((await screen.findByRole("alert")).textContent).toBe("Sem conexão. Tenta de novo em instantes.")
    expect(button("Tentar de novo")).toBeDefined()
  })
})

describe("asking for another code", () => {
  const START = new Date("2027-01-10T20:00:00Z").getTime()

  beforeEach(() => {
    vi.useFakeTimers({ now: START })
    savePendingCode({ email: EMAIL, requestedAt: START })
  })

  const pass = (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds))

  test("counts the wait down and then frees the button", async () => {
    await openScreen()
    expect(button("Reenviar em 1:00").disabled).toBe(true)

    await pass(18_000)
    expect(button("Reenviar em 0:42").disabled).toBe(true)

    await pass(37_000)
    expect(button("Reenviar em 0:05").disabled).toBe(true)

    await pass(5_000)
    expect(button("Reenviar código").disabled).toBe(false)
  })

  test("keeps the e-mail and the count after a reload", async () => {
    const { unmount } = await openScreen()
    await pass(18_000)
    unmount()

    await openScreen()

    expect(button("Reenviar em 0:42")).toBeDefined()
    expect(document.body.textContent).toContain(EMAIL)
  })

  test("confirms the new code, clears the boxes and starts another wait", async () => {
    savePendingCode({ email: EMAIL, requestedAt: START - 60_000 })
    await openScreen()
    type("123")

    fireEvent.click(button("Reenviar código"))
    await pass(0)

    expect(sendCode).toHaveBeenCalledWith({ email: EMAIL, type: "sign-in" })
    expect(toast.success).toHaveBeenCalledWith("Código novo enviado.")
    expect(boxes().value).toBe("")
    expect(boxes().disabled).toBe(false)
    expect(document.activeElement).toBe(boxes())
    expect(button("Reenviar em 1:00")).toBeDefined()
    expect(readPendingCode()).toEqual({ email: EMAIL, requestedAt: START })
  })

  test("locks the boxes while another code is on its way", async () => {
    savePendingCode({ email: EMAIL, requestedAt: START - 60_000 })
    sendCode.mockImplementation(never)
    await openScreen()

    fireEvent.click(button("Reenviar código"))
    await pass(0)

    expect(boxes().disabled).toBe(true)
  })

  test("does not ask for another code while checking, even after the wait", async () => {
    savePendingCode({ email: EMAIL, requestedAt: START - 60_000 })
    checkCode.mockImplementation(never)
    await openScreen()

    type("123456")
    await pass(0)

    expect(button("Reenviar código").disabled).toBe(true)
  })

  test.each(["Voltar", "Trocar e-mail"])("drops the answer that arrives after %s", async (name) => {
    const old = { email: EMAIL, requestedAt: START - 60_000 }
    savePendingCode(old)
    let answer: (result: unknown) => void = () => {}
    sendCode.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    await openScreen()
    fireEvent.click(button("Reenviar código"))

    fireEvent.click(button(name))
    await act(async () => answer(OK))

    expect(readPendingCode()).toEqual(old)
    expect(toast.success).not.toHaveBeenCalled()
  })

  test("drops the answer that arrives after the browser went back", async () => {
    const old = { email: EMAIL, requestedAt: START - 60_000 }
    savePendingCode(old)
    let answer: (result: unknown) => void = () => {}
    sendCode.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const { unmount } = await openScreen()
    fireEvent.click(button("Reenviar código"))

    unmount()
    await act(async () => answer(OK))

    expect(readPendingCode()).toEqual(old)
    expect(toast.success).not.toHaveBeenCalled()
  })

  test("replaces a dead code without the wait and frees the boxes", async () => {
    checkCode.mockResolvedValue(refusal("sign_in_code_expired"))
    await openScreen()
    type("123456")
    await pass(0)

    fireEvent.click(button("Enviar outro código"))
    await pass(0)

    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.queryByRole("button", { name: "Enviar outro código" })).toBeNull()
    expect(boxes().value).toBe("")
    expect(boxes().disabled).toBe(false)
  })

  test("keeps a dead code locked when the API refuses another one", async () => {
    checkCode.mockResolvedValue(refusal("sign_in_code_expired"))
    sendCode.mockResolvedValue(refusal("sign_in_code_rate_limited", "Espere alguns minutos."))
    await openScreen()
    type("123456")
    await pass(0)

    fireEvent.click(button("Enviar outro código"))
    await pass(0)

    expect(screen.getByRole("alert").textContent).toBe("Espere alguns minutos.")
    expect(boxes().disabled).toBe(true)
    expect(button("Enviar outro código")).toBeDefined()
    expect(toast.success).not.toHaveBeenCalled()
  })

  test("repeats the request, and not the check, after a network failure", async () => {
    savePendingCode({ email: EMAIL, requestedAt: START - 60_000 })
    sendCode.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    await openScreen()
    fireEvent.click(button("Reenviar código"))
    await pass(0)

    expect(screen.getByRole("alert").textContent).toBe("Sem conexão. Tenta de novo em instantes.")
    fireEvent.click(button("Tentar de novo"))
    await pass(0)

    expect(sendCode).toHaveBeenCalledTimes(2)
    expect(checkCode).not.toHaveBeenCalled()
    expect(toast.success).toHaveBeenCalledTimes(1)
  })
})
