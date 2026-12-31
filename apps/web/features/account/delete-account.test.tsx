import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import type { Account, AccountDeletion } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { authClient } from "../../lib/auth-client"
import { AccessGate } from "../access/access-gate"
import { comeBackToTab, settle } from "../access/test-support"
import { readLastGroup, saveLastGroup } from "../access/last-group"
import { leaveApp } from "../access/leave-app"
import { SESSION } from "../group-shell/testing"
import { refusal } from "../players/test-support"
import { readPendingCode, savePendingCode } from "../sign-in/pending-code"
import {
  ACCOUNT,
  accountOf,
  answer,
  DELETE,
  lostAnswer,
  mustTransfer,
  openAccount,
  PELADA_GROUP,
  question,
  RACHA_GROUP,
} from "./test-support"

const router = vi.hoisted(() => ({ replace: vi.fn(), back: vi.fn(), push: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/account" }))
vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn(), signOut: vi.fn() } }))
vi.mock("../access/leave-app", () => ({ leaveApp: vi.fn() }))

const getSession = vi.mocked(authClient.getSession) as unknown as ReturnType<typeof vi.fn>

const TITLE = "Excluir sua conta?"
const WARNING =
  "Seus dados de conta são apagados, sem volta. Nos grupos, seu jogador fica no histórico como Jogador removido."
const PASS_ON = "Passe o Racha do Bolinha para outra pessoa antes de excluir a conta."
const UNCONFIRMED = "Não deu para confirmar se a conta foi excluída. Tenta de novo em instantes."
const CHANGED = "Sua conta mudou desde que você abriu esta tela. Confere de novo."
const SESSION_OVER = "Sua sessão acabou antes da exclusão. Entre de novo para conferir a conta."
const CLOSING = "Só você tem conta no Racha do Bolinha. Ao excluir a sua, o grupo é encerrado."
const SIGNED_IN = { data: SESSION, error: null }
const SIGNED_OUT = { data: null, error: null }
const OTHER = { data: { ...SESSION, user: { ...SESSION.user, id: "u2", email: "bia@email.com" } }, error: null }

const deleted = () => new Response(null, { status: 204 })
const mustPassOn = (...groups: object[]) =>
  Response.json({ code: "owner_must_transfer_group", message: PASS_ON, details: { groups } }, { status: 409 })

beforeEach(() => {
  getSession.mockResolvedValue(SIGNED_IN)
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

const opener = () => screen.findByRole("button", { name: "Excluir minha conta" })

async function ask(title = TITLE) {
  const button = await opener()
  button.focus()
  fireEvent.click(button)
  await screen.findByRole("alertdialog", { name: title })
  return button
}

const changed = () => refusal(409, "account_deletion_changed", CHANGED)
const closes = (...groups: Extract<AccountDeletion, { outcome: "closes_groups" }>["groups"]): Partial<Account> => ({
  deletion: { outcome: "closes_groups", groups },
})
const notices = () => screen.queryAllByText(/navegador|sessão|conexão/i).map((notice) => notice.textContent)

const deletes = (api: ReturnType<typeof openAccount>["api"]) => api.writes().map(({ route }) => route)

describe("the question", () => {
  test("cancelling deletes nothing and gives the keyboard back to the button", async () => {
    const { api } = openAccount()
    const button = await ask()

    expect(question().getByText(WARNING)).toBeDefined()
    answer("Cancelar")

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(button))
    expect(api.writes()).toEqual([])
  })

  test("CA11: warns that the group ends when nobody else has an account in it", async () => {
    openAccount(accountOf({ deletion: { outcome: "closes_groups", groups: [RACHA_GROUP] } }))
    await ask()

    expect(
      question().getByText("Só você tem conta no Racha do Bolinha. Ao excluir a sua, o grupo é encerrado.")
    ).toBeDefined()
    expect(question().getByText(WARNING)).toBeDefined()
    expect(question().getByRole("button", { name: "Excluir conta" })).toBeDefined()
  })

  test("CA10: the owner of a group with other members passes it on first", async () => {
    const { api } = openAccount(accountOf({ deletion: mustTransfer(RACHA_GROUP) }))
    const button = await ask("Passe o grupo antes")

    expect(question().getByText(PASS_ON)).toBeDefined()
    expect(question().getByRole("link", { name: "Ver membros" }).getAttribute("href")).toBe(
      "/g/racha-do-bolinha/manage/members"
    )
    expect(question().queryByRole("button", { name: "Excluir conta" })).toBeNull()
    answer("Fechar")

    await waitFor(() => expect(document.activeElement).toBe(button))
    expect(api.writes()).toEqual([])
  })

  test("CA10: names each group when there is more than one", async () => {
    openAccount(accountOf({ deletion: mustTransfer(RACHA_GROUP, PELADA_GROUP) }))
    await ask("Passe os grupos antes")

    expect(
      question().getByText(
        "Passe o Racha do Bolinha e o Pelada de quinta para outra pessoa antes de excluir a conta."
      )
    ).toBeDefined()
    expect(question().getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Membros do Racha do Bolinha",
      "Membros do Pelada de quinta",
    ])
    // Only one primary button per screen, so none of them is.
    expect(question().getAllByRole("link").filter((link) => link.classList.contains("bg-primary"))).toEqual([])
  })

  test.each([
    ["one group", [RACHA_GROUP], "Passe o grupo antes"],
    ["two groups", [RACHA_GROUP, PELADA_GROUP], "Passe os grupos antes"],
  ])("the links to the members grow with a long name: %s", async (_, groups, title) => {
    openAccount(accountOf({ deletion: mustTransfer(...groups) }))
    await ask(title)

    for (const { classList } of question().getAllByRole("link")) {
      expect([...classList].filter((name) => name.startsWith("h-"))).toEqual([])
      expect([...classList]).toEqual(expect.arrayContaining(["min-h-button", "whitespace-normal"]))
      expect([...classList]).not.toContain("whitespace-nowrap")
    }
  })

  test("CA14: is not offered to a protected account", async () => {
    openAccount(accountOf({ deletion: { outcome: "protected" } }))

    expect(await screen.findByText("rodrigo@email.com")).toBeDefined()
    expect(screen.queryByRole("button", { name: "Excluir minha conta" })).toBeNull()
  })

  test.each<[string, AccountDeletion, string]>([
    ["somebody entered the group", mustTransfer(RACHA_GROUP), "Passe o grupo antes"],
    ["the group was passed on", { outcome: "free" }, TITLE],
  ])("reads the account again before it opens: %s", async (_, latest, title) => {
    const { server } = openAccount(accountOf({ deletion: { outcome: "closes_groups", groups: [RACHA_GROUP] } }))
    await opener()
    server.account = accountOf({ deletion: latest })

    await ask(title)

    expect(question().queryByText(/o grupo é encerrado/)).toBeNull()
  })

  test("does not open when the account cannot be read again, and says so", async () => {
    const { api } = openAccount()
    await opener()
    api.handlers[ACCOUNT] = lostAnswer

    fireEvent.click(await opener())

    expect((await screen.findByRole("alert")).textContent).toBe("Sem conexão. Tenta de novo em instantes.")
    expect(screen.queryByRole("alertdialog")).toBeNull()
  })

  test("CA14: says so when the account became protected in the meantime", async () => {
    const { server } = openAccount()
    await opener()
    server.account = accountOf({ deletion: { outcome: "protected" } })

    fireEvent.click(await opener())

    expect(await screen.findByText("Esta conta não pode ser excluída por aqui.")).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("button", { name: "Excluir minha conta" })).toBeNull())
    expect(screen.queryByRole("alertdialog")).toBeNull()
  })
})

describe("the deletion", () => {
  test("deletes once, forgets what signing out forgets and goes to the sign-in", async () => {
    const { api } = openAccount(accountOf(), { [DELETE]: deleted })
    saveLastGroup("racha-do-bolinha")
    savePendingCode({ email: "rodrigo@email.com", requestedAt: 1 })
    await ask()

    const confirm = question().getByRole("button", { name: "Excluir conta" })
    fireEvent.click(confirm)
    fireEvent.click(confirm)

    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
    expect(deletes(api)).toEqual([DELETE])
    expect(readLastGroup()).toBeNull()
    expect(readPendingCode()).toBeNull()
  })

  test("does not close while it is deleting", async () => {
    openAccount(accountOf(), { [DELETE]: () => new Promise(() => {}) })
    await ask()

    answer("Excluir conta")
    await waitFor(() =>
      expect(question().getByRole("button", { name: "Excluir conta" }).getAttribute("aria-busy")).toBe("true")
    )
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" })

    expect(screen.getByRole("alertdialog")).toBeDefined()
  })

  test("CA10: a refusal of the API asks to pass the group on, and keeps the keyboard in the question", async () => {
    openAccount(accountOf(), { [DELETE]: () => mustPassOn(RACHA_GROUP) })
    await ask()

    answer("Excluir conta")

    await screen.findByRole("alertdialog", { name: "Passe o grupo antes" })
    expect(question().getByRole("alert").textContent).toBe(PASS_ON)
    expect(question().getByRole("link", { name: "Ver membros" })).toBeDefined()
    expect(document.activeElement).toBe(question().getByRole("button", { name: "Fechar" }))
    expect(leaveApp).not.toHaveBeenCalled()
  })

  test("CA13: who is in a game in progress is told to wait for its end", async () => {
    const text = "Você está num jogo em andamento. Dá para excluir a conta quando ele acabar."
    const { api } = openAccount(accountOf(), { [DELETE]: () => refusal(409, "session_in_progress", text) })
    await ask()
    answer("Excluir conta")

    expect((await question().findByRole("alert")).textContent).toBe(text)
    api.handlers[DELETE] = deleted
    answer("Excluir conta")
    await waitFor(() => expect(leaveApp).toHaveBeenCalled())
  })

  test("CA14: a refusal of the API takes the option away and moves the keyboard to the title", async () => {
    openAccount(accountOf(), {
      [DELETE]: () => refusal(409, "superadmin_is_protected", "Esta conta não pode ser excluída por aqui."),
    })
    await ask()

    answer("Excluir conta")

    expect(await screen.findByText("Esta conta não pode ser excluída por aqui.")).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("button", { name: "Excluir minha conta" })).toBeNull())
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Minha conta" }))
    )
  })

  test("says the account is busy, and deletes on another try", async () => {
    const { api } = openAccount(accountOf(), {
      [DELETE]: () => refusal(503, "account_busy", "Muita coisa mudando na sua conta agora. Tenta de novo."),
    })
    await ask()
    answer("Excluir conta")
    expect((await question().findByRole("alert")).textContent).toBe(
      "Muita coisa mudando na sua conta agora. Tenta de novo."
    )

    api.handlers[DELETE] = deleted
    answer("Excluir conta")

    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
  })

  test("a session that ends with the request is not taken for a deletion", async () => {
    const { queryClient } = openAccount(accountOf(), {
      [DELETE]: () => refusal(401, "unauthenticated", "Entre para continuar."),
    })
    saveLastGroup("racha-do-bolinha")
    await ask()

    answer("Excluir conta")

    expect(await screen.findByText(SESSION_OVER)).toBeDefined()
    expect(queryClient.getQueryData(["access"])).toEqual({ status: "signed_out" })
    expect(readLastGroup()).toBeNull()
    expect(leaveApp).not.toHaveBeenCalled()
  })
})

describe("a lost answer", () => {
  test.each([
    ["no answer", lostAnswer],
    ["a failure after the deletion", () => refusal(500, "internal_error", "Algo deu errado do nosso lado.")],
  ])("goes to the sign-in when there is no session any more: %s", async (_, failure) => {
    openAccount(accountOf(), {
      [DELETE]: () => {
        getSession.mockResolvedValue(SIGNED_OUT)
        return failure()
      },
    })
    await ask()

    answer("Excluir conta")

    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
  })

  test("does not say that it failed while the session goes on", async () => {
    openAccount(accountOf(), { [DELETE]: lostAnswer })
    await ask()

    answer("Excluir conta")

    expect((await question().findByRole("alert")).textContent).toBe(UNCONFIRMED)
    expect(leaveApp).not.toHaveBeenCalled()
  })

  test("on another try, takes the missing session as the deletion that worked", async () => {
    const { api } = openAccount(accountOf(), {
      [DELETE]: () => {
        getSession.mockRejectedValue(new TypeError("Failed to fetch"))
        return lostAnswer()
      },
    })
    await ask()
    answer("Excluir conta")
    expect((await question().findByRole("alert")).textContent).toBe(UNCONFIRMED)

    getSession.mockResolvedValue(SIGNED_OUT)
    answer("Excluir conta")

    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
    expect(deletes(api)).toEqual([DELETE])
  })

  test("still remembers the lost answer after a try that found the account busy", async () => {
    const { api } = openAccount(accountOf(), { [DELETE]: lostAnswer })
    await ask()
    answer("Excluir conta")
    await question().findByText(UNCONFIRMED)
    api.handlers[DELETE] = () => refusal(503, "account_busy", "Muita coisa mudando na sua conta agora. Tenta de novo.")
    answer("Excluir conta")
    await question().findByText("Muita coisa mudando na sua conta agora. Tenta de novo.")

    getSession.mockResolvedValue(SIGNED_OUT)
    answer("Excluir conta")

    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
  })

  test.each([
    ["reading the account", ACCOUNT],
    ["the second request", DELETE],
  ])("on another try, a refused session in %s is the deletion that worked", async (_, route) => {
    const { api } = openAccount(accountOf(), { [DELETE]: lostAnswer })
    await ask()
    answer("Excluir conta")
    await question().findByText(UNCONFIRMED)

    api.handlers[route] = () => refusal(401, "unauthenticated", "Entre para continuar.")
    answer("Excluir conta")

    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
  })
})

describe("only what the screen showed", () => {
  test.each([
    ["no group", accountOf(), []],
    ["the groups of the warning", accountOf(closes(RACHA_GROUP, PELADA_GROUP)), [RACHA_GROUP.id, PELADA_GROUP.id]],
  ])("sends the account and %s", async (_, account, closingGroupIds) => {
    const { api } = openAccount(account, { [DELETE]: deleted })
    await ask()

    answer("Excluir conta")

    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
    expect(api.writes()).toEqual([{ route: DELETE, body: { accountId: account.id, closingGroupIds } }])
  })

  test("sends what the question says, even when a newer reading says something else", async () => {
    const { api, server, queryClient } = openAccount(accountOf(), { [DELETE]: changed })
    await ask()
    server.account = accountOf(closes(RACHA_GROUP))
    await act(() => queryClient.refetchQueries({ queryKey: ["account"] }))

    answer("Excluir conta")

    await question().findByText(CHANGED)
    expect(api.writes()[0]?.body).toEqual({ accountId: accountOf().id, closingGroupIds: [] })
  })

  test("a refusal because something changed shows the new state and asks again", async () => {
    const { api, server } = openAccount(accountOf(), { [DELETE]: changed })
    await ask()
    server.account = accountOf(closes(RACHA_GROUP))

    answer("Excluir conta")

    expect(await question().findByText(CHANGED)).toBeDefined()
    expect(question().getByText(CLOSING)).toBeDefined()
    expect(api.writes()).toHaveLength(1)

    api.handlers[DELETE] = deleted
    answer("Excluir conta")
    await waitFor(() => expect(leaveApp).toHaveBeenCalledTimes(1))
    expect(api.writes()[1]?.body).toEqual({ accountId: accountOf().id, closingGroupIds: [RACHA_GROUP.id] })
  })

  test("another try reads the account again, and asks again when it changed", async () => {
    const { api, server } = openAccount(accountOf(), {
      [DELETE]: () => refusal(503, "account_busy", "Muita coisa mudando na sua conta agora. Tenta de novo."),
    })
    await ask()
    answer("Excluir conta")
    await question().findByRole("alert")
    server.account = accountOf(closes(RACHA_GROUP))

    answer("Excluir conta")

    expect(await question().findByText(CHANGED)).toBeDefined()
    expect(question().getByText(CLOSING)).toBeDefined()
    expect(api.writes()).toHaveLength(1)
  })

  test("asks to pass the group on when that is what changed", async () => {
    const { server } = openAccount(accountOf(closes(RACHA_GROUP)), { [DELETE]: changed })
    await ask()
    server.account = accountOf({ deletion: mustTransfer(RACHA_GROUP) })

    answer("Excluir conta")

    await screen.findByRole("alertdialog", { name: "Passe o grupo antes" })
    expect(question().getByText(PASS_ON)).toBeDefined()
    expect(question().getByText(CHANGED)).toBeDefined()
  })

  test("reads again on the next try when the new state could not be read", async () => {
    const { api, server } = openAccount(accountOf(), { [DELETE]: changed })
    await ask()
    api.handlers[ACCOUNT] = lostAnswer
    answer("Excluir conta")
    expect((await question().findByRole("alert")).textContent).toBe(CHANGED)

    server.account = accountOf(closes(RACHA_GROUP))
    api.handlers[ACCOUNT] = () => Response.json(server.account)
    answer("Excluir conta")

    expect(await question().findByText(CLOSING)).toBeDefined()
    expect(api.writes()).toHaveLength(1)
  })
})

describe("whose account it is", () => {
  test("deletes nothing when another account signed in on another tab", async () => {
    const { api } = openAccount(accountOf(), { [DELETE]: deleted, "GET /groups": () => Response.json({ groups: [] }) }, (page) => (
      <AccessGate>{page}</AccessGate>
    ))
    await ask()
    api.handlers[ACCOUNT] = () => Response.json(accountOf({ id: "u2", email: "bia@email.com", players: [] }))
    getSession.mockResolvedValue(OTHER)

    answer("Excluir conta")

    expect(await screen.findByText("Outra conta entrou neste navegador. Nenhuma conta foi excluída.")).toBeDefined()
    expect(await screen.findByText("bia@email.com")).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(api.writes()).toEqual([])
    expect(leaveApp).not.toHaveBeenCalled()
  })

  test.each([
    ["worked", deleted],
    ["was refused", () => mustPassOn({ id: RACHA_GROUP.id, slug: RACHA_GROUP.slug, name: RACHA_GROUP.name })],
    ["found the session over", () => refusal(401, "unauthenticated", "Entre para continuar.")],
  ])("a deletion that %s after another account signed in leaves that one alone", async (_, answerLate) => {
    let release = () => {}
    const released = new Promise<void>((resolve) => (release = resolve))
    const { api, queryClient } = openAccount(
      accountOf(),
      { [DELETE]: () => released.then(answerLate), "GET /groups": () => Response.json({ groups: [] }) },
      (page) => <AccessGate>{page}</AccessGate>
    )
    await ask()
    answer("Excluir conta")
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    api.handlers[ACCOUNT] = () => Response.json(accountOf({ id: "u2", email: "bia@email.com", players: [] }))
    getSession.mockResolvedValue(OTHER)
    await comeBackToTab(queryClient)
    await screen.findByText("bia@email.com")
    saveLastGroup("racha-da-bia")
    release()
    await act(settle)

    expect(leaveApp).not.toHaveBeenCalled()
    expect(readLastGroup()).toBe("racha-da-bia")
    expect(screen.getByText("bia@email.com")).toBeDefined()
    expect(notices()).toEqual([])
    expect(screen.queryByRole("alertdialog")).toBeNull()
  })

  test("does not ask about an account that is not the one on the screen", async () => {
    const { server } = openAccount()
    await opener()
    server.account = accountOf({ id: "u2", email: "bia@email.com" })

    fireEvent.click(await opener())

    expect(await screen.findByText("Outra conta entrou neste navegador. Nenhuma conta foi excluída.")).toBeDefined()
    expect(notices()).toHaveLength(1)
    expect(screen.queryByRole("alertdialog")).toBeNull()
  })

  test("says it once, and closes the question, when the access cannot be read either", async () => {
    openAccount(accountOf(), { [DELETE]: deleted })
    await ask()
    getSession.mockResolvedValue(OTHER)

    answer("Excluir conta")

    expect(await screen.findByText("Outra conta entrou neste navegador. Nenhuma conta foi excluída.")).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(notices()).toHaveLength(1)
  })

  test("forgets the account when the session is over before the question opens", async () => {
    const { api, queryClient } = openAccount(accountOf(), {}, (page) => <AccessGate>{page}</AccessGate>)
    saveLastGroup("racha-do-bolinha")
    await opener()
    queryClient.setQueryData(["groups", "racha-do-bolinha", "players", "all"], { players: [] })
    api.handlers[ACCOUNT] = () => refusal(401, "unauthenticated", "Entre para continuar.")

    fireEvent.click(await opener())

    expect(await screen.findByText(SESSION_OVER)).toBeDefined()
    expect(notices()).toHaveLength(1)
    expect(readLastGroup()).toBeNull()
    const stored = queryClient.getQueryCache().getAll().filter(({ state }) => state.data !== undefined)
    expect(stored.map(({ queryKey }) => queryKey)).toEqual([["access"]])
    expect(queryClient.getQueryData(["access"])).toEqual({ status: "signed_out" })
  })

  test("does not say that it deleted when the session ended before the request", async () => {
    const { api, queryClient } = openAccount(accountOf(), { [DELETE]: deleted })
    await ask()
    getSession.mockResolvedValue(SIGNED_OUT)

    answer("Excluir conta")

    expect(await screen.findByText(SESSION_OVER)).toBeDefined()
    expect(notices()).toHaveLength(1)
    await waitFor(() => expect(queryClient.getQueryData(["access"])).toMatchObject({ status: "signed_out" }))
    expect(api.writes()).toEqual([])
    expect(leaveApp).not.toHaveBeenCalled()
  })
})
