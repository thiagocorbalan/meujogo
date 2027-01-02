import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { RankingRow } from "./ranking-row.tsx"

afterEach(cleanup)

const row = { name: "Guga", initials: "GU", value: 3, unit: "gols" }

it("says the position, who it is, the details and the number with its unit", () => {
  render(<RankingRow {...row} position={2} meta="4 jogos" />)

  expect(screen.getByRole("listitem").textContent).toBe("2" + "GU" + "Guga" + "4 jogos" + "3 gols")
  expect(screen.queryByText("1º lugar")).toBeNull()
})

it("crowns the first place, and tells the reader which row is theirs", () => {
  render(<RankingRow {...row} position={1} meta="4 jogos" self />)

  expect(screen.getByRole("img", { name: "1º lugar" })).toBeDefined()
  expect(screen.getByRole("listitem").textContent).toContain("Você · 4 jogos")
})

it("has no place for a position in a list that has none", () => {
  render(<RankingRow {...row} self />)

  expect(screen.getByRole("listitem").textContent).toBe("GU" + "Guga" + "Você" + "3 gols")
})
