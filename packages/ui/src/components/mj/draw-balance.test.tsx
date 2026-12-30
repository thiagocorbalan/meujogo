import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { DrawBalance, type DrawBalanceProps } from "./draw-balance.tsx"

afterEach(cleanup)

const linesOf = (props: DrawBalanceProps) => {
  const { container } = render(<DrawBalance {...props} />)
  return [...container.querySelectorAll("p")].map((line) => line.textContent)
}

describe("the balance of a team", () => {
  it("has only the ELO and the goals without the attributes", () => {
    expect(linesOf({ averageElo: 1238.4, goalsPerMatch: 1.36 })).toEqual(["ELO médio 1238 · 1,4 gol por partida"])
  })

  it("has a line for the attributes when they come", () => {
    const attributes = { positions: { defense: 1, midfield: 2, attack: 1 }, skill: 8, pace: 7 }

    expect(linesOf({ averageElo: 1238, goalsPerMatch: 1.4, attributes })).toEqual([
      "ELO médio 1238 · 1,4 gol por partida",
      "1 recuado · 2 meio · 1 avançado · habilidade 8 · velocidade 7",
    ])
  })

  it.each([
    [0, "0 gol por partida"],
    [1.96, "2 gols por partida"],
    [2.13, "2,1 gols por partida"],
  ])("writes %d goals as %s", (goalsPerMatch, text) => {
    expect(linesOf({ averageElo: 1200, goalsPerMatch })).toEqual([`ELO médio 1200 · ${text}`])
  })

  it("agrees the positions with their count", () => {
    const attributes = { positions: { defense: 3, midfield: 0, attack: 2 }, skill: 11, pace: 9 }

    expect(linesOf({ averageElo: 1200, goalsPerMatch: 0, attributes })[1]).toBe(
      "3 recuados · 0 meio · 2 avançados · habilidade 11 · velocidade 9"
    )
  })
})
