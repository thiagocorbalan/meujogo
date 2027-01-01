import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { authClient } from "../../lib/auth-client"
import { readLastGroup, saveLastGroup } from "../access/last-group"
import { leaveApp } from "../access/leave-app"
import { SESSION } from "../group-shell/testing"
import { refusal } from "../players/test-support"
import { ACCOUNT, accountOf, answer, click, openAccount } from "./test-support"

const router = vi.hoisted(() => ({ replace: vi.fn(), back: vi.fn(), push: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => router }))
vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn(), signOut: vi.fn() } }))
vi.mock("../access/leave-app", () => ({ leaveApp: vi.fn() }))

const getSession = vi.mocked(authClient.getSession) as unknown as ReturnType<typeof vi.fn>
const signOut = vi.mocked(authClient.signOut) as unknown as ReturnType<typeof vi.fn>
const OFFLINE = "Sem conexão. Tenta de novo em instantes."

beforeEach(() => {
  getSession.mockResolvedValue({ data: SESSION, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

describe("the screen", () => {
  test("CA15: shows the account, one item per group and the appearance", async () => {
    openAccount()

    expect(await screen.findByText("rodrigo@email.com")).toBeDefined()
    expect(screen.getByRole("heading", { level: 1, name: "Minha conta" })).toBeDefined()
    expect(screen.getAllByRole("heading", { level: 2 }).map((title) => title.textContent)).toEqual([
      "Conta",
      "Seus jogadores",
      "Aparência",
    ])
    expect(screen.getAllByRole("listitem").map((row) => row.textContent)).toEqual([
      "rodrigo@email.comE-mail",
      "GoogleForma de login",
      "DDigãoRacha do Bolinha · Rodrigo Ferraz",
      "RFRodrigo F.Pelada de quinta",
    ])
    expect(screen.getByRole("group", { name: "Tema" })).toBeDefined()
    expect(screen.getByRole("button", { name: "Sair" })).toBeDefined()
    expect(screen.getByRole("button", { name: "Excluir minha conta" })).toBeDefined()
  })

  test("names the sign-in by e-mail code, and hides the players of who has none", async () => {
    openAccount(accountOf({ signInMethod: "email_code", players: [] }))

    expect(await screen.findByText("Código por e-mail")).toBeDefined()
    expect(screen.queryByRole("heading", { name: "Seus jogadores" })).toBeNull()
    expect(screen.getByRole("button", { name: "Excluir minha conta" })).toBeDefined()
  })

  test("shows that it is loading, with the way out already there", () => {
    openAccount(accountOf(), { [ACCOUNT]: () => new Promise(() => {}) })

    expect(screen.getByRole("status", { name: "Carregando" })).toBeDefined()
    expect(screen.getByRole("button", { name: "Sair" })).toBeDefined()
    expect(screen.queryByRole("button", { name: "Excluir minha conta" })).toBeNull()
  })

  test("shows the failure and loads again on request", async () => {
    const { api } = openAccount(accountOf(), { [ACCOUNT]: () => refusal(400, "bad_request", "Pedido inválido.") })

    expect((await screen.findByRole("alert")).textContent).toContain(OFFLINE)
    expect(screen.getByRole("button", { name: "Sair" })).toBeDefined()
    api.handlers[ACCOUNT] = () => Response.json(accountOf())
    click("Tentar de novo")

    expect(await screen.findByText("rodrigo@email.com")).toBeDefined()
  })

  test("goes back to the app when it was opened by its address", () => {
    openAccount()

    click("Voltar")

    expect(router.replace).toHaveBeenCalledWith("/")
  })
})

describe("CA5: signing out", () => {
  async function ask() {
    const button = screen.getByRole("button", { name: "Sair" })
    button.focus()
    fireEvent.click(button)
    await screen.findByRole("alertdialog", { name: "Sair do Meu Jogo?" })
    return button
  }

  test("cancelling keeps the session and gives the keyboard back to the button", async () => {
    openAccount()
    const button = await ask()

    answer("Cancelar")

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(button))
    expect(signOut).not.toHaveBeenCalled()
  })

  test("confirming ends the session, forgets the last group and leaves the app", async () => {
    signOut.mockResolvedValue({ data: { success: true }, error: null })
    saveLastGroup("racha-do-bolinha")
    openAccount()
    await ask()

    answer("Sair")

    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
    expect(signOut).toHaveBeenCalledTimes(1)
    expect(readLastGroup()).toBeNull()
  })

  test("without a connection, stays and says why, and works on another try", async () => {
    signOut.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    signOut.mockResolvedValueOnce({ data: { success: true }, error: null })
    openAccount()
    await ask()

    answer("Sair")
    expect(await screen.findByText("Precisa de internet para sair da conta.")).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(leaveApp).not.toHaveBeenCalled()

    await ask()
    answer("Sair")
    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
  })

  test("leaves at once when the session was already over", async () => {
    getSession.mockResolvedValue({ data: null, error: null })
    openAccount()
    await ask()

    answer("Sair")

    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
    expect(signOut).not.toHaveBeenCalled()
  })

  test("does not end the session of another account that signed in on another tab", async () => {
    openAccount()
    await ask()
    getSession.mockResolvedValue({ data: { user: { ...SESSION.user, id: "u2", email: "bia@email.com" } }, error: null })

    answer("Sair")

    expect(await screen.findByText("Outra conta entrou neste navegador. A sessão dela continua aberta.")).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(screen.queryByText(OFFLINE)).toBeNull()
    expect(signOut).not.toHaveBeenCalled()
    expect(leaveApp).not.toHaveBeenCalled()
  })
})
