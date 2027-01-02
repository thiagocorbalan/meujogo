import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { PlayerStandingsTable, type PlayerStanding } from "./player-standings-table.tsx"

afterEach(cleanup)

const player = (fields: Partial<PlayerStanding> & { name: string }): PlayerStanding => ({
  id: fields.name,
  initials: "XX",
  position: 1,
  points: 0,
  played: 1,
  wins: 0,
  draws: 0,
  losses: 0,
  pointsRate: 0,
  goals: 0,
  ...fields,
})

const cellsOf = (row: HTMLElement) =>
  within(row)
    .getAllByRole("cell")
    .map((cell) => {
      const read = cell.cloneNode(true) as HTMLElement
      read.querySelectorAll("[aria-hidden=true]").forEach((hidden) => hidden.remove())
      return read.textContent
    })

it("reads each column by its whole name, with the wins, draws and losses next to the player", () => {
  render(
    <PlayerStandingsTable
      label="Classificação"
      players={[
        player({ name: "Guga", points: 31, played: 18, wins: 9, draws: 4, losses: 5, pointsRate: 31 / 54, goals: 12 }),
        player({ name: "Rafa", position: 2, points: 4, played: 3, wins: 1, draws: 1, losses: 1, pointsRate: 4 / 9 }),
      ]}
    />
  )

  const names = screen.getAllByRole("columnheader").map((head) => head.querySelector(".sr-only")?.textContent ?? head.textContent)
  expect(names).toEqual(["Posição", "Jogador", "Pontos", "Jogos", "Aproveitamento", "Gols"])
  const [, ...rows] = screen.getAllByRole("row")
  expect(rows.map(cellsOf)).toEqual([
    ["1", "Guga9 vitórias, 4 empates, 5 derrotas", "31", "18", "57%", "12"],
    ["2", "Rafa1 vitória, 1 empate, 1 derrota", "4", "3", "44%", "0"],
  ])
})

it("writes which row is of the reader, besides the color", () => {
  render(<PlayerStandingsTable label="Classificação" players={[player({ name: "Guga" }), player({ name: "Rafa", self: true })]} />)

  const [, other, own] = screen.getAllByRole("row")
  expect(own!.dataset.self).toBe("true")
  expect(within(own!).getByText("(você)")).toBeTruthy()
  expect(other!.dataset.self).toBeUndefined()
  expect(within(other!).queryByText("(você)")).toBeNull()
})

it("gives the crown to who it is told, and calls a champion only who is one", () => {
  render(
    <PlayerStandingsTable
      label="Classificação"
      players={[player({ name: "Guga", crown: "champion" }), player({ name: "Rafa", crown: "leader" }), player({ name: "Teteu" })]}
    />
  )

  const [, champion, leader, other] = screen.getAllByRole("row")
  expect(within(champion!).getByRole("img", { name: "Campeão da temporada" })).toBeTruthy()
  expect(within(leader!).getByRole("img", { name: "1º lugar" })).toBeTruthy()
  expect(within(other!).queryByRole("img")).toBeNull()
})
