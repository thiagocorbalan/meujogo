import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { useSyncExternalStore } from "react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { SESSION } from "../../../../../../../features/group-shell/testing"
import { PLAYERS_PATH, playerOf, renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import { pass } from "../../../../../../../features/sessions/next-match-test-support"
import { later } from "../../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["manage", "players", "ratings"],
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(onAddressChange, () => window.location.search)),
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const dudu = playerOf({ name: "Dudu" })
const lucao = playerOf({ name: "Lucão" })
const bia = playerOf({ name: "Bia", attributesRatedAt: "2026-12-01T12:00:00.000Z" })

/** Next tells `useSearchParams` about `replaceState`; here it is the stub of the history that does. */
const addressListeners = new Set<() => void>()
function onAddressChange(listener: () => void) {
  addressListeners.add(listener)
  return () => addressListeners.delete(listener)
}

beforeEach(() => {
  vi.useFakeTimers()
  navigation.slug = SLUG
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  window.history.replaceState(null, "", `/g/${SLUG}/manage/players/ratings`)
  const replaceState = window.history.replaceState.bind(window.history)
  vi.spyOn(window.history, "replaceState").mockImplementation((...change) => {
    replaceState(...change)
    addressListeners.forEach((listener) => listener())
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

/** The list comes long after the screen. */
async function openLate() {
  const { response, answer } = later()
  stubApi({ [`GET ${PLAYERS_PATH}/attributes`]: () => response })
  renderInGroup(<Page />, "admin")
  await pass(2000)
  answer(Response.json({ players: [dudu, lucao, bia] }))
  await pass(20)
}

const byFinger = { detail: 1 }
const rate = (name: string) =>
  fireEvent.click(within(screen.getByRole("group", { name: `Atributos de ${name}` })).getByRole("button", { name: "Alta" }), byFinger)
const pick = (name: RegExp) =>
  fireEvent.click(within(screen.getByRole("group", { name: "Filtrar jogadores" })).getByRole("button", { name }), byFinger)
const back = () => fireEvent.click(screen.getByRole("button", { name: "Voltar" }), byFinger)
const count = () => screen.getByText(/Ninguém marcado ainda|para salvar/).textContent

test("the second tap of a double one rates nobody when the list shows up, and then one player goes right after the other", async () => {
  await openLate()
  await pass(400)
  rate("Dudu")
  expect(count()).toBe("Ninguém marcado ainda")

  await pass(100)
  rate("Dudu")
  rate("Lucão")
  expect(count()).toBe("2 jogadores para salvar")
})

test("the rows that a filter brings wait, and the other filters do not", async () => {
  await openLate()
  await pass(500)
  pick(/^Sem avaliação/)
  rate("Dudu")
  expect(count()).toBe("Ninguém marcado ainda")

  pick(/^Todos/)
  expect(screen.getByRole("group", { name: "Atributos de Bia" })).toBeDefined()
  await pass(500)
  rate("Bia")
  expect(count()).toBe("1 jogador para salvar")
})

test("the second tap of a double one on staying rates nobody", async () => {
  await openLate()
  await pass(500)
  rate("Dudu")
  back()
  await pass(500)
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Continuar editando" }), byFinger)
  await pass(200)
  rate("Lucão")
  expect(count()).toBe("1 jogador para salvar")

  await pass(300)
  rate("Lucão")
  expect(count()).toBe("2 jogadores para salvar")
})
