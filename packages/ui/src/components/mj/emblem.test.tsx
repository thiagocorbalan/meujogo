import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { Emblem } from "./emblem.tsx"

afterEach(cleanup)

it("is the plate of the season, without a face", () => {
  render(<Emblem title="season_champion" value={1} />)

  const emblem = screen.getByRole("img", { name: "Campeão da temporada" })
  expect(emblem.querySelector("img")?.getAttribute("src")).toContain("placa-temporada")
  expect(emblem.querySelector('[data-slot="avatar"]')).toBeNull()
})

it("is not read out next to a text that says the same", () => {
  render(<Emblem title="season_champion" value={1} label="" />)

  expect(screen.queryByRole("img")).toBeNull()
})
