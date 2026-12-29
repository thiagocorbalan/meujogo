import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { ComponentProps } from "react"
import { afterEach, expect, it, vi } from "vitest"
import { iconPath } from "@meujogo/ui/icons"
import { PlayerRatingRow } from "./player-rating-row.tsx"

afterEach(cleanup)

const VALUE = { skill: "medium", fieldPosition: "midfield", pace: "medium" } as const

function renderRow(props: Partial<ComponentProps<typeof PlayerRatingRow>> = {}) {
  const onRate = vi.fn()
  render(
    <ul>
      <PlayerRatingRow id="p1" name="Dudu" initials="DU" value={VALUE} status="unrated" onRate={onRate} {...props} />
    </ul>
  )
  return onRate
}

it.each([
  ["unrated", "Sem avaliação"],
  ["to-save", "Falta salvar"],
] as const)("writes that the player is %s", (status, text) => {
  renderRow({ status })

  expect(screen.getByRole("listitem").textContent).toContain(`Dudu${text}`)
})

it("does not mark with a check what is not saved yet", () => {
  renderRow({ status: "to-save" })

  const chip = screen.getByText("Falta salvar")
  expect(chip.querySelector("path")?.getAttribute("d")).toBe(iconPath("edit"))
})

it("has no chip for who is already rated", () => {
  renderRow({ status: "rated" })

  expect(screen.queryByText("Sem avaliação")).toBeNull()
  expect(screen.queryByText("Falta salvar")).toBeNull()
})

it("tells whose level was chosen, with the other two, the current level included", () => {
  const onRate = renderRow()

  fireEvent.click(screen.getByRole("button", { name: "Alta" }))
  fireEvent.click(screen.getByRole("button", { name: "Meio" }))

  expect(onRate.mock.calls).toEqual([
    ["p1", { ...VALUE, skill: "high" }],
    ["p1", VALUE],
  ])
})
