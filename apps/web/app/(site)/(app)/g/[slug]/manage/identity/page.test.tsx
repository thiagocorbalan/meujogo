import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
  click,
  field,
  messageOf,
  openIdentity,
  PATCH,
  save,
  saveButton,
  SAVED,
  signedInAs,
  type,
} from "../../../../../../../features/identity/test-support"
import { refusal, SLUG } from "../../../../../../../features/players/test-support"
import { metadata } from "./page"

const navigation = vi.hoisted(() => ({ slug: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const session = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["manage", "identity"],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: session }))

const NAME = "Nome do grupo"
const ADDRESS = "Endereço do grupo"
const COLOR = "Cor personalizada"
const LONG_NAME = "a".repeat(41)
const TAKEN = "Esse endereço já tem dono. Tenta outro."

beforeEach(() => {
  navigation.slug = SLUG
  session.getSession.mockResolvedValue(signedInAs())
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const sample = (caption: string) => within(screen.getByText(caption).closest("figure")!)
const crestColors = () =>
  [...document.querySelectorAll<HTMLElement>('[data-slot="group-crest"]')].map((crest) => crest.style.backgroundColor)

test("has the name of the screen in the document", () => {
  expect(metadata.title).toBe("Identidade")
})

describe("reading", () => {
  test.each(["moderator", "player"] as const)("a %s sees everything and changes nothing", async (role) => {
    await openIdentity({ role, initial: { accentColor: "#2F6FD6" } })

    expect(screen.getAllByRole("term").map((term) => term.textContent)).toEqual([NAME, ADDRESS, "Emblema", "Cor de destaque"])
    expect(screen.getAllByRole("definition").map((value) => value.textContent)).toEqual([
      "Racha do Bolinha",
      `meujogo.app/g/${SLUG}`,
      "Nenhum",
      "#2F6FD6",
    ])
    expect(sample("Assim fica no app").getByText("Racha do Bolinha")).toBeDefined()
    expect(screen.queryByRole("textbox")).toBeNull()
    expect(saveButton()).toBeNull()
  })
})

describe("editing", () => {
  test("opens with what is saved, and the action comes with the first change", async () => {
    await openIdentity({ role: "owner", initial: { accentColor: "#2F6FD6" } })
    expect([field(NAME).value, field(ADDRESS).value, field(COLOR).value]).toEqual(["Racha do Bolinha", SLUG, "#2F6FD6"])
    expect(screen.getByRole("button", { name: "Azul" }).getAttribute("aria-pressed")).toBe("true")
    expect(saveButton()).toBeNull()

    type(NAME, "Racha")
    expect(saveButton()).not.toBeNull()
    type(NAME, "Racha do Bolinha ")
    expect(saveButton()).toBeNull()
  })

  test("the preview follows what is typed, before it is saved", async () => {
    const { api } = await openIdentity()

    type(NAME, "Pelada do Zé")
    type(ADDRESS, "Pelada do Zé")
    click("Roxo")

    expect(sample("Assim fica no app").getByText("Pelada do Zé")).toBeDefined()
    expect(sample("Assim chega no WhatsApp").getByText("Pelada do Zé")).toBeDefined()
    expect(sample("Assim chega no WhatsApp").getByText("meujogo.app/g/pelada-do-ze")).toBeDefined()
    expect(crestColors()).toEqual(Array(3).fill("rgb(139, 79, 217)"))
    expect(api.writes()).toEqual([])
  })

  test("sends only what changed, and stays on the screen", async () => {
    const { api } = await openIdentity()

    type(NAME, " Racha do Zé ")
    save()

    expect(await screen.findByText(SAVED)).toBeDefined()
    expect(api.writes()).toEqual([{ route: PATCH, body: { name: "Racha do Zé" } }])
    expect(field(NAME).value).toBe("Racha do Zé")
    expect(saveButton()).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test("a double tap saves once", async () => {
    const { api } = await openIdentity()
    type(NAME, "Racha do Zé")

    save()
    save()

    await screen.findByText(SAVED)
    expect(api.writes()).toHaveLength(1)
  })
})

test("nothing can be changed while it is being saved", async () => {
  await openIdentity({ handlers: { [PATCH]: () => new Promise(() => {}) } })
  type(NAME, "Racha do Zé")
  save()

  await waitFor(() => expect(screen.getByRole("group", { name: "Cor de destaque" }).getAttribute("aria-disabled")).toBe("true"))
  expect([field(NAME), field(ADDRESS), field(COLOR)].every(({ readOnly }) => readOnly)).toBe(true)
  click("Roxo")
  expect(field(COLOR).value).toBe("")
})

describe("what is refused", () => {
  test("CA2: a name with 41 characters shows the error in the field and saves nothing", async () => {
    const { api } = await openIdentity()

    type(NAME, LONG_NAME)
    save()

    expect(messageOf(field(NAME))).toBe("O nome do grupo tem no máximo 40 caracteres.")
    expect(document.activeElement).toBe(field(NAME))
    expect(field(NAME).value).toBe(LONG_NAME)
    expect(api.writes()).toEqual([])
    type(NAME, "Racha")
    expect(messageOf(field(NAME))).toBeUndefined()
  })

  test("leaving a field already tells what is wrong, and turns the address into one that works", async () => {
    await openIdentity()

    type(NAME, LONG_NAME)
    fireEvent.blur(field(NAME))
    type(ADDRESS, "  Várzea do Zé ")
    fireEvent.blur(field(ADDRESS))

    expect(messageOf(field(NAME))).toBe("O nome do grupo tem no máximo 40 caracteres.")
    expect(field(ADDRESS).value).toBe("varzea-do-ze")
    expect(messageOf(field(ADDRESS))).toBeUndefined()
  })

  test("CA1: an address that has an owner shows the error in the field", async () => {
    const { api } = await openIdentity({
      handlers: { [PATCH]: () => Response.json({ code: "slug_taken", message: TAKEN, details: { fields: { slug: [TAKEN] } } }, { status: 409 }) },
    })

    type(ADDRESS, "pelada-de-quinta")
    save()

    await waitFor(() => expect(messageOf(field(ADDRESS))).toBe(TAKEN))
    expect(screen.getAllByText(TAKEN)).toHaveLength(1)
    expect(document.activeElement).toBe(field(ADDRESS))
    expect(field(ADDRESS).value).toBe("pelada-de-quinta")
    expect(api.writes()).toHaveLength(1)
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test.each([
    ["#F2C200", "Essa cor some no fundo claro. Que tal esta?"],
    ["1c1426", "Essa cor some no fundo escuro. Que tal esta?"],
  ])("CA5: %s fades: says so, suggests one, and it is saved with one tap", async (color, message) => {
    const { api } = await openIdentity()

    type(COLOR, color)
    expect(messageOf(field(COLOR))).toBe(message)
    save()
    expect(api.writes()).toEqual([])
    expect(document.activeElement).toBe(field(COLOR))

    click("Usar esta")
    expect(messageOf(field(COLOR))).toBeUndefined()
    const suggested = field(COLOR).value
    save()

    await screen.findByText(SAVED)
    expect(suggested).toMatch(/^#[0-9A-F]{6}$/)
    expect(api.writes()[0]?.body).toEqual({ accentColor: suggested })
  })

  test("CA5: a color that only the API refuses comes with the suggestion of the API", async () => {
    const message = "Essa cor some no fundo claro. Que tal esta?"
    const details = { fields: { accentColor: [message] }, background: "light", suggestedColor: "#1F6B2C" }
    await openIdentity({
      handlers: { [PATCH]: () => Response.json({ code: "low_contrast", message, details }, { status: 400 }) },
    })

    click("Verde")
    save()

    await waitFor(() => expect(messageOf(field(COLOR))).toBe(message))
    click("Usar esta")
    expect(field(COLOR).value).toBe("#1F6B2C")
  })

  test("a text that is not a color says so on saving", async () => {
    const { api } = await openIdentity()

    type(COLOR, "azul")
    save()

    expect(messageOf(field(COLOR))).toBe("Escolha uma cor válida.")
    expect(api.writes()).toEqual([])
  })
})

test("CA6: the color of the group is only in the crests, and the theme does not change", async () => {
  const theme = document.documentElement.getAttribute("style")
  await openIdentity({ initial: { accentColor: "#C2409C" } })
  type(NAME, "Racha do Zé")

  const painted = [...document.querySelectorAll<HTMLElement>("[style]")].filter(({ style }) =>
    `${style.backgroundColor}${style.color}${style.borderColor}`.includes("rgb(194, 64, 156)")
  )
  const outside = painted.filter((element) => !element.matches('[data-slot="group-crest"]'))
  expect(painted.length).toBeGreaterThan(outside.length)
  // The field of the color itself shows it.
  expect(outside.every((element) => element.closest('[data-slot="color-picker"]'))).toBe(true)
  expect(document.documentElement.getAttribute("style")).toBe(theme)
})

describe("when saving fails", () => {
  test("busy: keeps what was typed and saves on the next try", async () => {
    const busy = "Muita coisa mudando na identidade agora. Tenta de novo."
    const { api } = await openIdentity()
    const works = api.handlers[PATCH]!
    api.handlers[PATCH] = () => refusal(503, "identity_busy", busy)
    type(NAME, "Racha do Zé")
    save()

    expect((await screen.findByRole("alert")).textContent).toBe(busy)
    api.handlers[PATCH] = works
    save()

    expect(await screen.findByText(SAVED)).toBeDefined()
  })

  test("a session that is over offers the sign-in in another tab, and sends nothing", async () => {
    const { api } = await openIdentity()
    session.getSession.mockResolvedValue({ data: null, error: null })
    type(NAME, "Racha do Zé")
    save()

    const link = await screen.findByRole("link", { name: "Entrar em outra aba" })
    expect(link.getAttribute("target")).toBe("_blank")
    expect(field(NAME).value).toBe("Racha do Zé")
    expect(api.writes()).toEqual([])
  })

  test("losing the role keeps what was typed and says why it cannot be saved", async () => {
    const { api } = await openIdentity()
    api.handlers[PATCH] = () => refusal(403, "forbidden", "Só um admin pode fazer isso.")
    api.handlers["GET /groups"] = () => Response.json({ groups: [playerGroup] })
    type(NAME, "Racha do Zé")
    save()

    expect(await screen.findByText(/^Você não é mais admin/)).toBeDefined()
    expect(field(NAME).value).toBe("Racha do Zé")
    expect(saveButton()?.hasAttribute("disabled")).toBe(true)
  })
})

const playerGroup = {
  id: "0b8f6a52-6a0e-4c0e-9d53-0d7a3a1f5b11",
  slug: SLUG,
  name: "Racha do Bolinha",
  role: "player",
  emblemUrl: null,
  accentColor: null,
}

describe("leaving with something to lose", () => {
  test("asks first, and staying keeps what was typed", async () => {
    await openIdentity()
    type(NAME, "Racha do Zé")

    click("Voltar")
    expect(await screen.findByRole("alertdialog", { name: "Sair sem salvar?" })).toBeDefined()
    click("Continuar editando")
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(field(NAME).value).toBe("Racha do Zé")

    click("Voltar")
    await screen.findByRole("alertdialog")
    click("Sair")
    expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/manage`)
  })

  test("does not ask when nothing changed", async () => {
    await openIdentity()

    click("Voltar")

    expect(screen.queryByRole("alertdialog")).toBeNull()
    expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/manage`)
  })
})
