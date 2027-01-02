import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, expect, test } from "vitest"
import { ChampionCard } from "./champion-card.tsx"

const player = (name: string) => ({ id: name, name, initials: name.slice(0, 2).toUpperCase() })
const red = { id: "red", name: "Time Vermelho", hex: "#D93636", players: ["Dudu", "Marcão", "Caio"].map(player) }
const black = { id: "black", name: "Time Preto", hex: "#1C1426", players: ["Ana"].map(player) }
const PHOTO = "https://api.test/champion-photo?v=1"

afterEach(cleanup)

test("has the photo, the day, the team and everybody who played for it", () => {
  render(<ChampionCard date="10/11" teams={[red]} photo={PHOTO} />)

  const card = screen.getByRole("article", { name: "10/11 · Time Vermelho" })
  expect(within(card).getByRole("img", { name: "Foto do campeão: Time Vermelho, 10/11" }).getAttribute("src")).toBe(PHOTO)
  expect(card.querySelector("[data-slot=vest]")?.getAttribute("data-color")).toBe("#D93636")
  expect(within(card).getByText("3 campeões")).toBeDefined()
  expect(within(card).getByText("Dudu, Marcão e Caio")).toBeDefined()
})

test("has the vest in the place of the photo when there is none", () => {
  render(<ChampionCard date="10/11" teams={[{ ...red, players: [player("Dudu")] }]} photo={null} />)

  expect(screen.queryByRole("img")).toBeNull()
  expect(document.querySelector("[data-slot=champion-vests] [data-slot=vest]")?.getAttribute("data-color")).toBe("#D93636")
  expect(screen.getByText("1 campeão")).toBeDefined()
})

test("co-champions share the card, each team with who played for it, and who played for both counts once", () => {
  render(<ChampionCard date="10/11" teams={[red, { ...black, players: [...black.players, player("Dudu")] }]} photo={null} />)

  expect(screen.getAllByRole("article", { name: "10/11 · Time Vermelho e Time Preto" })).toHaveLength(1)
  expect(document.querySelectorAll("[data-slot=champion-vests] [data-slot=vest]")).toHaveLength(2)
  expect(screen.getByText("4 campeões")).toBeDefined()
  expect(screen.getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual([
    expect.stringMatching(/Time Vermelho.*Dudu, Marcão e Caio$/),
    expect.stringMatching(/Time Preto.*Ana e Dudu$/),
  ])
})

test("a team without anybody left has only its name", () => {
  render(<ChampionCard date="10/11" teams={[{ ...red, players: [] }]} photo={null} />)

  expect(screen.getByRole("article").textContent).toBe("10/11 · Time Vermelho")
})
