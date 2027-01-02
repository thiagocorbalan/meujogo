import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { ChampionHero } from "./champion-hero.tsx"

afterEach(cleanup)

const red = { id: "red", color: "red", name: "Time Vermelho" } as const
const black = { id: "black", color: "black", name: "Time Preto" } as const

it.each([
  ["one team", [red], 10, "Campeão" + "Time Vermelho" + "10pontos"],
  ["teams tied in everything", [red, black], 1, "Cocampeões" + "Time Vermelho" + "Time Preto" + "1ponto"],
])("names the champion, with %s", (_, champions, points, text) => {
  render(<ChampionHero aria-label="Resultado" champions={champions} points={points} />)

  expect(screen.getByRole("region", { name: "Resultado" }).textContent).toBe(text)
})

it("has the points in gold only for a champion alone", () => {
  const { rerender } = render(<ChampionHero champions={[red]} points={10} />)
  expect(screen.getByText("10").classList.contains("text-gold")).toBe(true)

  rerender(<ChampionHero champions={[red, black]} points={10} />)
  expect(screen.getByText("10").classList.contains("text-gold")).toBe(false)
})
