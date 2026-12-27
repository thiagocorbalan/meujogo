import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { DetailList, DetailRow } from "./detail-list.tsx"

afterEach(cleanup)

it("ties each value to its label", () => {
  render(
    <DetailList>
      <DetailRow label="Quem sobra">Fila</DetailRow>
      <DetailRow label="Times" isNumber>
        3
      </DetailRow>
    </DetailList>
  )

  expect(screen.getAllByRole("term").map((term) => term.textContent)).toEqual(["Quem sobra", "Times"])
  expect(screen.getAllByRole("definition").map((value) => value.textContent)).toEqual(["Fila", "3"])
})
