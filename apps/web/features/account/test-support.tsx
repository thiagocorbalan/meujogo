import type { Account, AccountDeletion } from "@meujogo/shared"
import { Toaster } from "@meujogo/ui/components/ui/sonner"
import { fireEvent, screen, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { vi } from "vitest"
import { groupsAs, renderSignedIn, SESSION } from "../group-shell/testing"
import { stubApi } from "../players/test-support"
import { AccountScreen } from "./account-screen"

export const EMAIL = SESSION.user.email
export const ACCOUNT = "GET /me/account"
export const DELETE = "DELETE /me"

const [racha, pelada] = groupsAs("owner").map(({ id, slug, name }) => ({ id, slug, name }))
if (!racha || !pelada) throw new Error("The person of the tests is in two groups")
export const RACHA_GROUP = racha
export const PELADA_GROUP = pelada

export const inRacha = {
  group: racha,
  player: { id: "11111111-1111-4111-8111-111111111111", name: "Rodrigo Ferraz", nickname: "Digão", avatarUrl: null },
}
export const inPelada = {
  group: pelada,
  player: { id: "22222222-2222-4222-8222-222222222222", name: "Rodrigo F.", nickname: null, avatarUrl: null },
}

export function accountOf(fields: Partial<Account> = {}): Account {
  return { id: SESSION.user.id, email: EMAIL, signInMethod: "google", players: [inRacha, inPelada], deletion: { outcome: "free" }, ...fields }
}

export const mustTransfer = (...groups: { id: string; slug: string; name: string }[]): AccountDeletion => ({
  outcome: "must_transfer",
  groups,
})

type Handlers = Parameters<typeof stubApi>[0]

/** The screen over an API whose account the test can change through `server`. */
export function openAccount(account: Account = accountOf(), handlers: Handlers = {}, wrap = (page: ReactNode) => page) {
  // Sonner reads the system theme.
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never
  const server = { account }
  const api = stubApi({ [ACCOUNT]: () => Response.json(server.account), ...handlers })
  const { queryClient } = renderSignedIn(
    <>
      {wrap(<AccountScreen />)}
      <Toaster />
    </>
  )
  return { api, server, queryClient }
}

export const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }))
export const question = () => within(screen.getByRole("alertdialog"))
export const answer = (name: string) => fireEvent.click(question().getByRole("button", { name }))
export const lostAnswer = () => Promise.reject(new TypeError("Failed to fetch"))
