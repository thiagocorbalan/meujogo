import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { authClient } from "../../lib/auth-client"
import { readPendingCode, savePendingCode } from "./pending-code"
import { SignInScreen } from "./sign-in-screen"

const router = vi.hoisted(() => ({ push: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => router }))
vi.mock("../../lib/auth-client", () => ({
  authClient: { signIn: { social: vi.fn() }, emailOtp: { sendVerificationOtp: vi.fn() } },
}))

type Mock = ReturnType<typeof vi.fn>
const social = authClient.signIn.social as unknown as Mock
const sendCode = authClient.emailOtp.sendVerificationOtp as unknown as Mock

const OK = { data: { success: true }, error: null }
const never = () => new Promise(() => {})

const emailField = () => screen.getByRole<HTMLInputElement>("textbox", { name: "E-mail" })
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name })

function askForCode(email: string) {
  fireEvent.change(emailField(), { target: { value: email } })
  fireEvent.click(button("Receber código"))
}

/** True when the first element comes before the second in the document. */
function isBefore(first: Element, second: Element) {
  return Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)
}

const openAt = (url: string) => window.history.replaceState(null, "", url)

beforeEach(() => {
  openAt("/sign-in")
  social.mockResolvedValue({ data: { url: "https://accounts.google.com", redirect: true }, error: null })
  sendCode.mockResolvedValue(OK)
})

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  vi.resetAllMocks()
})

test("shows the copy of the sign-in screen, with the terms as plain text", () => {
  render(<SignInScreen next={null} />)

  expect(screen.getByRole("img", { name: "Meu Jogo" })).toBeDefined()
  expect(screen.getByRole("heading", { level: 1, name: "Entre para jogar" })).toBeDefined()
  expect(screen.getByText("Use sua conta Google ou receba um código no e-mail.")).toBeDefined()
  expect(emailField().placeholder).toBe("voce@email.com")
  expect(screen.getByText("Ao entrar você aceita os Termos e a Privacidade")).toBeDefined()
  expect(screen.queryByRole("link")).toBeNull()
  expect(screen.queryByRole("alert")).toBeNull()
})

describe("RN-150: code by e-mail", () => {
  test("refuses an invalid e-mail without calling the API and focuses the field", () => {
    render(<SignInScreen next={null} />)

    askForCode("rodrigo@email")

    expect(screen.getByRole("alert").textContent).toBe("Esse e-mail não parece certo. Confere?")
    expect(emailField().getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id)
    expect(document.activeElement).toBe(emailField())
    expect(sendCode).not.toHaveBeenCalled()
  })

  test("focuses the field again when the same mistake is repeated", () => {
    render(<SignInScreen next={null} />)
    askForCode("rodrigo@email")
    button("Receber código").focus()

    fireEvent.click(button("Receber código"))

    expect(document.activeElement).toBe(emailField())
  })

  test("asks for the code and opens the code screen, with no e-mail in the URL", async () => {
    render(<SignInScreen next="/g/racha?tab=1" />)

    askForCode(" rodrigo@email.com ")

    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/sign-in/code?next=%2Fg%2Fracha%3Ftab%3D1"))
    expect(sendCode).toHaveBeenCalledWith({ email: "rodrigo@email.com", type: "sign-in" })
    expect(readPendingCode()).toEqual({ email: "rodrigo@email.com", requestedAt: expect.any(Number) })
  })

  test("locks both buttons and the field while sending", () => {
    sendCode.mockImplementation(never)
    render(<SignInScreen next={null} />)

    askForCode("rodrigo@email.com")
    fireEvent.click(button("Receber código"))
    fireEvent.submit(emailField().form!)

    expect(button("Receber código").getAttribute("aria-busy")).toBe("true")
    expect(button("Entrar com Google").disabled).toBe(true)
    expect(emailField().disabled).toBe(true)
    expect(sendCode).toHaveBeenCalledTimes(1)
  })

  test("puts an e-mail the API refused under the field", async () => {
    sendCode.mockResolvedValue({ data: null, error: { status: 400, code: "invalid_email", message: "Inválido." } })
    render(<SignInScreen next={null} />)

    askForCode("rodrigo@email.com")

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe("Esse e-mail não parece certo. Confere?")
    expect(emailField().getAttribute("aria-describedby")).toBe(alert.id)
    await waitFor(() => expect(document.activeElement).toBe(emailField()))
  })

  test("shows the message of the API below the buttons, with nothing to retry", async () => {
    sendCode.mockResolvedValue({
      data: null,
      error: { status: 429, code: "sign_in_code_rate_limited", message: "Espere alguns minutos." },
    })
    render(<SignInScreen next={null} />)

    askForCode("rodrigo@email.com")

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe("Espere alguns minutos.")
    expect(isBefore(button("Receber código"), alert)).toBe(true)
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull()
    expect(router.push).not.toHaveBeenCalled()
  })

  test("offers to repeat the request without a connection", async () => {
    sendCode.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    render(<SignInScreen next={null} />)
    askForCode("rodrigo@email.com")

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe("Sem conexão. Tenta de novo em instantes.")
    expect(isBefore(button("Receber código"), alert)).toBe(true)
    fireEvent.click(button("Tentar de novo"))

    expect(screen.queryByRole("alert")).toBeNull()
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/sign-in/code"))
    expect(sendCode).toHaveBeenCalledTimes(2)
    expect(social).not.toHaveBeenCalled()
  })

  test("comes back with the e-mail of the last request filled in", () => {
    savePendingCode({ email: "rodrigo@email.com", requestedAt: 1 })
    render(<SignInScreen next={null} />)

    expect(emailField().value).toBe("rodrigo@email.com")
  })
})

describe("a failure that came in the URL", () => {
  test.each(["Entrar com Google", "Receber código"])("leaves the URL on a new try with %s, which keeps the next path", (name) => {
    openAt("/sign-in?next=%2Fg%2Fracha&error=access_denied")
    const { unmount } = render(<SignInScreen next="/g/racha" />)

    fireEvent.click(button(name))

    expect(window.location.pathname + window.location.search).toBe("/sign-in?next=%2Fg%2Fracha")
    unmount()
    render(<SignInScreen next="/g/racha" />)
    expect(screen.queryByRole("alert")).toBeNull()
  })
})

test("an answer that arrives after the person left opens nothing", async () => {
  let answer: (result: unknown) => void = () => {}
  sendCode.mockReturnValue(new Promise((resolve) => (answer = resolve)))
  const { unmount } = render(<SignInScreen next={null} />)
  askForCode("rodrigo@email.com")

  unmount()
  await act(async () => answer(OK))

  expect(router.push).not.toHaveBeenCalled()
  expect(readPendingCode()).toBeNull()
})

describe("RN-150: Google", () => {
  test("returns to the absolute sign-in URL with the next path, on success and on failure", async () => {
    render(<SignInScreen next="/g/racha" />)

    fireEvent.click(button("Entrar com Google"))

    const url = `${window.location.origin}/sign-in?next=%2Fg%2Fracha`
    await waitFor(() =>
      expect(social).toHaveBeenCalledWith({ provider: "google", callbackURL: url, errorCallbackURL: url })
    )
  })

  test("stays locked after a success, until the page goes to Google", async () => {
    render(<SignInScreen next={null} />)

    await act(async () => void fireEvent.click(button("Entrar com Google")))

    expect(button("Entrar com Google").getAttribute("aria-busy")).toBe("true")
    expect(button("Receber código").disabled).toBe(true)
    expect(emailField().disabled).toBe(true)
  })

  test("unlocks when the browser brings the page back from Google", async () => {
    render(<SignInScreen next={null} />)
    await act(async () => void fireEvent.click(button("Entrar com Google")))

    act(() => void window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })))

    expect(button("Entrar com Google").getAttribute("aria-busy")).toBeNull()
    expect(emailField().disabled).toBe(false)
  })

  test("shows a failure above the buttons", async () => {
    social.mockResolvedValue({ data: null, error: { status: 404, message: "Provider not found" } })
    render(<SignInScreen next={null} />)

    fireEvent.click(button("Entrar com Google"))

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe("Não deu para entrar com o Google. Tenta de novo.")
    expect(isBefore(alert, button("Entrar com Google"))).toBe(true)
  })

  test("repeats Google, and not the code, after a network failure", async () => {
    social.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    render(<SignInScreen next={null} />)
    fireEvent.click(button("Entrar com Google"))

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe("Sem conexão. Tenta de novo em instantes.")
    expect(isBefore(button("Receber código"), alert)).toBe(true)
    fireEvent.click(button("Tentar de novo"))

    await waitFor(() => expect(social).toHaveBeenCalledTimes(2))
    expect(sendCode).not.toHaveBeenCalled()
  })

  test("shows the failure that came in the URL and drops it on the next try", () => {
    sendCode.mockImplementation(never)
    openAt("/sign-in?error=access_denied")
    render(<SignInScreen next={null} />)

    const alert = screen.getByRole("alert")
    expect(alert.textContent).toBe("Não deu para entrar com o Google. Tenta de novo.")
    expect(isBefore(alert, button("Entrar com Google"))).toBe(true)
    askForCode("rodrigo@email.com")

    expect(screen.queryByRole("alert")).toBeNull()
  })
})

test("RN-210: shows a banned account below the buttons, with nothing to retry", () => {
  openAt("/sign-in?error=banned")
  render(<SignInScreen next={null} />)

  const alert = screen.getByRole("alert")
  expect(alert.textContent).toBe("Esta conta não pode entrar no Meu Jogo.")
  expect(isBefore(button("Receber código"), alert)).toBe(true)
  expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull()
})
