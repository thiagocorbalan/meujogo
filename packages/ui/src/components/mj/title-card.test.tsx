import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { iconPath } from "@meujogo/ui/icons"
import { TitleCard, type TitleCardProps } from "./title-card.tsx"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const draw = (props: Partial<TitleCardProps> = {}) =>
  render(<TitleCard title="top_scorer" value={7} name="Dudu" initials="DU" {...props} />)
const card = () => screen.getByRole("img")

it.each([
  ["night_champion", 1, "Campeão da noite: Dudu, 1º lugar", "placa-ouro", "champion"],
  ["top_scorer", 7, "Artilheiro da noite: Dudu, 7 gols", "placa-rosa", "goal"],
  ["top_scorer", 1, "Artilheiro da noite: Dudu, 1 gol", "placa-rosa", "goal"],
  ["top_assister", 1, "Garçom da noite: Dudu, 1 assistência", "placa-ciano", "assist"],
  ["top_assister", 4, "Garçom da noite: Dudu, 4 assistências", "placa-ciano", "assist"],
  ["best_goalkeeper", 0, "Paredão da noite: Dudu, 0 gols sofridos", "placa-ciano", "goalkeeper"],
  ["best_goalkeeper", 1, "Paredão da noite: Dudu, 1 gol sofrido", "placa-ciano", "goalkeeper"],
  ["unbeaten", 5, "Invicto: Dudu, 5 noites seguidas sem perder", "placa-rosa", "unbeaten"],
  ["rising_elo", 42, "ELO em alta: Dudu, +42 de ELO", "placa-ciano", "elo"],
] as const)("%s with %d is read as what was won, by whom and with how much", (title, value, label, plate, icon) => {
  draw({ title, value })

  expect(card().getAttribute("aria-label")).toBe(label)
  expect(card().querySelector("img")?.getAttribute("src")).toContain(plate)
  expect(card().querySelector("svg path")?.getAttribute("d")).toBe(iconPath(icon))
})

it("shows the initials in the frame without a photo", () => {
  draw()

  expect(screen.getByText("DU")).toBeDefined()
})

it("shows a person when the name gives no initials either", () => {
  draw({ initials: "" })

  expect([...card().querySelectorAll("svg path")].map((path) => path.getAttribute("d"))).toContain(iconPath("account"))
})

it("shrinks a name that does not fit, and leaves one that does", () => {
  const observed: (() => void)[] = []
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(notify: () => void) {
        observed.push(notify)
      }
      observe() {}
      disconnect() {}
    }
  )
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(100)
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.textContent.startsWith("Wanderley") ? 160 : 90
  })
  const { rerender } = draw({ name: "Wanderley Vasconcelos" })
  observed.forEach((notify) => notify())
  expect(screen.getByText("Wanderley Vasconcelos").style.scale).toBe("0.625")

  rerender(<TitleCard title="top_scorer" value={7} name="Dudu" initials="DU" />)
  observed.forEach((notify) => notify())
  expect(screen.getByText("Dudu").style.scale).toBe("1")
})
