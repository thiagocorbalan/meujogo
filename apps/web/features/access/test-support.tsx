import type { QueryClient } from "@tanstack/react-query"
import { act, screen } from "@testing-library/react"
import { expect, type Mock } from "vitest"
import { SESSION } from "../group-shell/testing"
import { REFUSED_SENDER, refusal } from "../players/test-support"
import { accessQuery, checkAccountChange } from "./access-query"

export const OTHER_SESSION = {
  data: { ...SESSION, user: { ...SESSION.user, id: "u2", name: "Marta Reis", email: "marta@email.com" } },
  error: null,
}

type Browser = {
  queryClient: QueryClient
  /** Of the stubbed API. */
  handlers: Record<string, unknown>
  getSession: unknown
}

/** Somebody else signs in on another tab, and this one does not know it yet. */
export async function signInOnAnotherTab({ queryClient, handlers, getSession }: Browser) {
  const session = getSession as Mock
  const access = queryClient.getQueryData(accessQuery.queryKey)
  const groups = access?.status === "signed_in" ? access.groups : []
  handlers["GET /groups"] = () => Response.json({ groups })
  session.mockResolvedValue({ data: SESSION, error: null })
  // As in the app, where what is in the cache has an owner since the access was first read.
  await act(() => queryClient.fetchQuery({ ...accessQuery, staleTime: 0 }))
  session.mockResolvedValue(OTHER_SESSION)
  handlers[REFUSED_SENDER] = () => refusal(409, "sender_changed", "Outra conta entrou neste navegador.")
}

/** The person comes back to this tab, which finds out who is signed in. */
export async function comeBackToTab(queryClient: QueryClient) {
  await act(async () => {
    await checkAccountChange(queryClient)
    await settle()
  })
}

/** Time enough for a late answer to get to the screen. */
export function settle() {
  return new Promise((resolve) => setTimeout(resolve, 20))
}

const changeNotice = (unsaved?: string) => ["Outra conta entrou neste navegador.", unsaved].filter(Boolean).join(" ")

/** Waits in real time. With a fake clock, move it and use `expectOnlyChangeNotice`. */
export async function expectChangeNotice(unsaved?: string) {
  await screen.findByText(changeNotice(unsaved))
  await act(settle)
  expectOnlyChangeNotice(unsaved)
}

/** The only thing that the screen says about the write. Without `unsaved`, that something was lost is not said. */
export function expectOnlyChangeNotice(unsaved?: string) {
  expect(screen.getByText(changeNotice(unsaved))).toBeDefined()
  expect(screen.getAllByText(/Outra conta entrou/)).toHaveLength(1)
  expect(screen.queryByText(/Sem conexão|Sua sessão acabou|Tenta de novo/)).toBeNull()
}
