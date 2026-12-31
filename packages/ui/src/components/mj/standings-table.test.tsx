import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { StandingsTable, type StandingsTeam } from "./standings-table.tsx"

afterEach(cleanup)

const team = (fields: Partial<StandingsTeam> & { name: string }): StandingsTeam => ({
  hex: "#D93636",
  id: fields.name,
  position: 1,
  leader: false,
  points: 0,
  played: 0,
  wins: 0,
  draws: 0,
  losses: 0,
  goalDifference: 0,
  ...fields,
}) as StandingsTeam

const cellsOf = (row: HTMLElement) => within(row).getAllByRole("cell").map((cell) => cell.textContent)

it("reads each column by its whole name, and the difference with its sign", () => {
  render(
    <StandingsTable
      label="Classificação"
      teams={[
        team({ name: "Vermelho", leader: true, points: 4, played: 2, wins: 1, draws: 1, goalDifference: 1 }),
        team({ name: "Preto", position: 2, points: 3, played: 2, wins: 1, losses: 1 }),
        team({ name: "Amarelo", position: 3, points: 1, played: 2, draws: 1, losses: 1, goalDifference: -1 }),
      ]}
    />
  )

  const table = screen.getByRole("table", { name: "Classificação" })
  const names = [...table.querySelectorAll("th")].map((head) => head.querySelector(".sr-only")?.textContent ?? head.textContent)
  expect(names).toEqual(["Posição", "Time", "Pontos", "Jogos", "Vitórias", "Empates", "Derrotas", "Saldo de gols"])
  const [, ...rows] = within(table).getAllByRole("row")
  expect(rows.map(cellsOf)).toEqual([
    ["11º lugar", "Vermelho", "4", "2", "1", "1", "0", "+1"],
    ["2", "Preto", "3", "2", "1", "0", "1", "0"],
    ["3", "Amarelo", "1", "2", "0", "1", "1", "−1"],
  ])
  expect(screen.getByText("Desempate: pontos › saldo › gols pró › confronto direto")).toBeTruthy()
})

it("gives the crown to every team tied at the top, and to nobody else", () => {
  render(
    <StandingsTable
      label="Classificação"
      teams={[team({ name: "Vermelho", leader: true }), team({ name: "Preto", leader: true }), team({ name: "Azul", position: 3 })]}
    />
  )

  expect(screen.getAllByRole("img", { name: "1º lugar" })).toHaveLength(2)
})

it("when compact, keeps only what decides the place", () => {
  render(<StandingsTable compact label="Classificação" teams={[team({ name: "Vermelho", points: 4, played: 2, wins: 1, goalDifference: 1 })]} />)

  const [, row] = screen.getAllByRole("row")
  expect(cellsOf(row!)).toEqual(["1", "Vermelho", "4", "2", "+1"])
  expect(screen.queryByText(/Desempate/)).toBeNull()
})
