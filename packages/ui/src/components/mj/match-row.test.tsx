import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { MatchRow } from "./match-row.tsx"

afterEach(cleanup)

const TEAMS = { home: { hex: "#D93636", name: "Vermelho" }, away: { hex: "#F2C200", name: "Amarelo" } }

it("shows the score, and how a draw ended", () => {
  render(<MatchRow number={2} match={{ ...TEAMS, homeGoals: 1, awayGoals: 1, note: "Empate · Amarelo ficou" }} />)

  expect(screen.getByRole("listitem").textContent).toBe("2Vermelho1 × 1AmareloEmpate · Amarelo ficou")
  expect(screen.queryByText("Ao vivo")).toBeNull()
})

it("says that a match is live, besides the red dot", () => {
  render(<MatchRow number={4} match={{ ...TEAMS, homeGoals: 1, awayGoals: 2, live: true }} />)

  expect(screen.getByRole("listitem").textContent?.toLowerCase()).toContain("ao vivo")
})

it("without the teams yet, says so only once to who listens", () => {
  render(<MatchRow number={5} />)

  expect(screen.getAllByText("A definir").filter((text) => !text.closest("[aria-hidden]"))).toHaveLength(1)
})
