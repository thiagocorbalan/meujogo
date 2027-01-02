import type { GroupRole, SeasonClosingPreview } from "@meujogo/shared"
import { focusManager } from "@tanstack/react-query"
import { act, fireEvent, screen, within } from "@testing-library/react"
import type { ReactNode } from "react"
import { groupsAs } from "../group-shell/testing"
import { refusal, renderInGroup, SLUG } from "../players/test-support"
import { pass } from "../sessions/next-match-test-support"
import { nextSeason, previewOf, SEASON_ROUTES as ROUTES, stubSeasons } from "./test-support"

export const RANKING = `/g/${SLUG}/ranking`
export const ASK = "Encerrar a temporada"
export const CONFIRM = "Encerrar"

export type Opening = {
  role?: GroupRole
  preview?: Partial<SeasonClosingPreview>
  handlers?: Parameters<typeof stubSeasons>[0]
}

/** An API that closes the season once, and then answers with what it saved. */
export async function openClosing(page: ReactNode, { role = "admin", preview, handlers = {} }: Opening = {}) {
  let saved: ReturnType<typeof nextSeason> | undefined
  const close = (name: string) => {
    saved ??= nextSeason(name)
    api.state.season = { id: saved.id, name: saved.name, startsOn: saved.startsOn }
    return saved
  }
  const api = stubSeasons({
    [ROUTES.preview]: () =>
      saved ? refusal(409, "season_already_closed", "Esta temporada já foi encerrada.") : Response.json(previewOf(preview)),
    [ROUTES.close]: ({ body }) => Response.json(close((body as { nextName: string }).nextName)),
    "GET /groups": () => Response.json({ groups: groupsAs(role) }),
    ...handlers,
  })
  const queryClient = renderInGroup(page, role)
  await pass(50)
  return { ...api, close, queryClient }
}

export const question = () => screen.queryByRole("alertdialog", { name: "Encerrar a temporada 2026?" })
export const inQuestion = (name: string) => within(question()!).getByRole<HTMLButtonElement>("button", { name })
export const nameField = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Nome da próxima temporada" })
export const askButton = () => screen.getByRole<HTMLButtonElement>("button", { name: ASK })
export const rename = (name: string) => fireEvent.change(nameField(), { target: { value: name } })

/** With the question open, and past the time of a double tap. */
export async function ask() {
  fireEvent.click(askButton())
  await pass(600)
}

export async function confirm(name = CONFIRM) {
  fireEvent.click(inQuestion(name))
  await pass(50)
}

export async function comeBackToTab() {
  await act(() => {
    focusManager.setFocused(false)
    focusManager.setFocused(true)
  })
  await pass(50)
}
