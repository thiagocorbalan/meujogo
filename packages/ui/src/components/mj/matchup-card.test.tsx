import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { MatchupCard } from "./matchup-card.tsx"

afterEach(cleanup)

const HOME = { color: "black", name: "Preto" } as const
const AWAY = { hex: "#0FA3A3", name: "Verde-água" }

it("reads as one match, with the vest of each team and why they play", () => {
  const { container } = render(<MatchupCard home={HOME} away={AWAY} rule="Amarelo completou 2 seguidas e sai." />)

  expect(container.textContent).toBe("Preto × Verde-água" + "Amarelo completou 2 seguidas e sai.")
  const vests = [...container.querySelectorAll('[data-slot="vest"]')]
  expect(vests.map((vest) => vest.getAttribute("data-color"))).toEqual(["black", "#0FA3A3"])
})

it("has room for one action, and stands without the rule", () => {
  render(<MatchupCard home={HOME} away={AWAY} action={<button type="button">Trocar times</button>} />)

  expect(screen.getByRole("button", { name: "Trocar times" })).toBeDefined()
  expect(screen.queryByText(/sai/)).toBeNull()
})
