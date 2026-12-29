import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { refusal, stubApi } from "../players/test-support"
import { authClient } from "../../lib/auth-client"
import { SignInEntry } from "./sign-in-entry"

const router = vi.hoisted(() => ({ push: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => router }))
vi.mock("../../lib/auth-client", () => ({
  authClient: { signIn: { social: vi.fn() }, emailOtp: { sendVerificationOtp: vi.fn() } },
}))

const TOKEN = "k3VtQm8ZxR0aYpL6wNfJ2sHcTbE9uGdXoI1vKqWzM4A"
const INVITE = `/invite/${TOKEN}`
const SIGN_IN = `/sign-in?invite=${TOKEN}`
const GET = `GET /invites/${TOKEN}`
const RACHA = { name: "Racha do Bolinha", emblemUrl: null, accentColor: "#2F6FD6" }

function open(next: string | null, answer: () => Response | Promise<Response>, url = SIGN_IN) {
  window.history.replaceState(null, "", url)
  const api = stubApi({ [GET]: answer })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SignInEntry next={next} />
    </QueryClientProvider>
  )
  return api
}

const form = () => screen.findByRole("textbox", { name: "E-mail" })
const card = () => document.querySelector('[data-slot="invite-card"]')

beforeEach(() => {
  vi.mocked(authClient.signIn.social).mockResolvedValue({ data: {}, error: null } as never)
  vi.mocked(authClient.emailOtp.sendVerificationOtp).mockResolvedValue({ data: { success: true }, error: null })
})

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

test("says which group invites, in its color", async () => {
  open(INVITE, () => Response.json(RACHA))
  await form()

  expect(card()?.textContent).toBe("RBVocê recebeu um convite para oRacha do Bolinha")
  const crest = card()?.querySelector<HTMLElement>('[data-slot="group-crest"]')
  expect(crest?.style.backgroundColor).toBe("rgb(47, 111, 214)")
})

test("comes back to the invite through Google", async () => {
  open(INVITE, () => Response.json(RACHA))
  await form()
  fireEvent.click(screen.getByRole("button", { name: "Entrar com Google" }))

  const url = window.location.origin + SIGN_IN
  await waitFor(() =>
    expect(authClient.signIn.social).toHaveBeenCalledWith({ provider: "google", callbackURL: url, errorCallbackURL: url })
  )
})

test("comes back to the invite through the code", async () => {
  open(INVITE, () => Response.json(RACHA))
  fireEvent.change(await form(), { target: { value: "rodrigo@email.com" } })
  fireEvent.click(screen.getByRole("button", { name: "Receber código" }))

  await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/sign-in/code?invite=${TOKEN}`))
})

test("CA1: an expired invite does not ask to sign in, but lets who already asked to enter", async () => {
  open(INVITE, () => refusal(410, "invite_expired", "Convite expirado"))

  expect(await screen.findByRole("heading", { name: "Convite expirado, peça um novo ao organizador" })).toBeDefined()
  expect(screen.queryByRole("textbox")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Já pedi para entrar" }))

  expect(await form()).toBeDefined()
  expect(card()).toBeNull()
})

test("CA1: an unavailable group has nothing to offer", async () => {
  open(INVITE, () => refusal(410, "group_unavailable", "Indisponível"))

  expect(await screen.findByRole("heading", { name: "Este grupo está indisponível." })).toBeDefined()
  expect(screen.queryByRole("button")).toBeNull()
})

test("a token that cannot be one is expired without asking the API", async () => {
  const api = open("/invite/abc", () => Response.json(RACHA))

  expect(await screen.findByRole("heading", { name: /^Convite expirado/ })).toBeDefined()
  expect(api.reads()).toEqual([])
})

test("the person signs in even when the invite cannot be read", async () => {
  open(INVITE, () => new Response(null, { status: 400 }))

  expect(await form()).toBeDefined()
  expect(card()).toBeNull()
})

test("a failure of Google is shown over an expired invite", async () => {
  open(INVITE, () => refusal(410, "invite_expired", "Convite expirado"), `${SIGN_IN}&error=access_denied`)

  expect((await screen.findByRole("alert")).textContent).toBe("Não deu para entrar com o Google. Tenta de novo.")
})

test.each([null, "/g/racha", `${INVITE}/pending?group=1`])("asks nothing about an invite on the way to %s", async (next) => {
  const api = open(next, () => Response.json(RACHA), "/sign-in")

  expect(await form()).toBeDefined()
  expect(api.reads()).toEqual([])
})
