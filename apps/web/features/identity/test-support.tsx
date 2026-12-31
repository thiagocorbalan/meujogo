import type { GroupRole, GroupSummary } from "@meujogo/shared"
import { fireEvent, screen, waitFor } from "@testing-library/react"
import { expect } from "vitest"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import { groupDetail, groupsAs, SESSION } from "../group-shell/testing"
import { renderInGroup, stubApi, SLUG } from "../players/test-support"
import { IdentityScreen } from "./identity-screen"

export const PATCH = `PATCH /groups/${SLUG}/identity`
export const PUT = `PUT /groups/${SLUG}/emblem`
export const DELETE = `DELETE /groups/${SLUG}/emblem`
export const EMBLEM_URL = "https://api.test/uploads/novo.webp"
export const SAVED = "Identidade salva."

type Handlers = Parameters<typeof stubApi>[0]

type Options = { role?: GroupRole; initial?: Partial<GroupSummary>; handlers?: Handlers }

/** An API that keeps what it is sent, with the group on the screen. */
export async function openIdentity({ role = "admin", initial = {}, handlers = {} }: Options = {}) {
  let stored: GroupSummary = { ...groupsAs(role)[0]!, ...initial }
  const api = stubApi({
    [PATCH]: ({ body }) => {
      stored = { ...stored, ...(body as Partial<GroupSummary>) }
      return Response.json(stored)
    },
    [PUT]: () => {
      stored = { ...stored, emblemUrl: EMBLEM_URL }
      return Response.json({ emblemUrl: EMBLEM_URL })
    },
    [DELETE]: () => {
      stored = { ...stored, emblemUrl: null }
      return new Response(null, { status: 204 })
    },
    "GET /groups": () => Response.json({ groups: [stored, groupsAs(role)[1]] }),
    ...handlers,
  })
  const queryClient = renderInGroup(<IdentityScreen />, role)
  if (Object.keys(initial).length > 0) {
    queryClient.setQueryData(ACCESS_QUERY_KEY, (access: object) => ({ ...access, groups: [stored, groupsAs(role)[1]] }))
  }
  await screen.findByRole("heading", { level: 1, name: "Identidade" })
  await waitFor(() => expect(queryClient.getQueryData(["groups", SLUG])).toBeDefined())
  return { api, queryClient, detail: () => ({ ...groupDetail(SLUG, "2026"), ...stored }) }
}

/** What the sign-in service answers for the person of the tests. */
export const signedInAs = (email = SESSION.user.email) => ({ data: { ...SESSION, user: { ...SESSION.user, id: email === SESSION.user.email ? SESSION.user.id : `id of ${email}`, email } }, error: null })

export const field = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name })
export const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })
export const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
export const save = () => click("Salvar")
export const saveButton = () => screen.queryByRole("button", { name: "Salvar" })
export const messageOf = (control: HTMLElement) =>
  (control.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id))
    .find((element) => element?.getAttribute("role") === "alert")?.textContent

/** Chooses an image and waits until it can be cropped. Needs `stubImages`. */
export async function openCrop() {
  const input = screen.getByLabelText<HTMLInputElement>(/^Emblema/)
  fireEvent.change(input, { target: { files: [new File(["foto"], "escudo.png", { type: "image/png" })] } })
  await screen.findByRole("dialog", { name: "Enquadrar o emblema" })
  fireEvent.load(document.querySelector(".reactEasyCrop_Image")!)
  await waitFor(() => expect(screen.getByRole("button", { name: "Usar imagem" }).hasAttribute("disabled")).toBe(false))
}

export async function chooseEmblem() {
  await openCrop()
  click("Usar imagem")
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
}
