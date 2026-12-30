import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { FilterPills } from "./filter-pills.tsx"

afterEach(cleanup)

const options = [
  { value: "active", label: "Ativos", count: 19 },
  { value: "injured", label: "Lesionados", count: 0 },
  { value: "all", label: "Todos" },
]

function renderPills() {
  const onChange = vi.fn()
  render(<FilterPills label="Filtrar jogadores" options={options} value="active" onChange={onChange} />)
  return onChange
}

it("names the group and each pill with its count, zero included", () => {
  renderPills()

  expect(screen.getByRole("group", { name: "Filtrar jogadores" })).toBeDefined()
  expect(screen.getAllByRole("button").map((pill) => pill.textContent)).toEqual(["Ativos 19", "Lesionados 0", "Todos"])
})

it("marks only the chosen pill as pressed", () => {
  renderPills()

  expect(screen.getAllByRole("button").map((pill) => pill.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"])
})

it("reports the pill that was chosen", () => {
  const onChange = renderPills()

  fireEvent.click(screen.getByRole("button", { name: "Lesionados 0" }))

  expect(onChange).toHaveBeenCalledExactlyOnceWith("injured")
})

it("disabled, keeps the choice and the focus, and says it is off", () => {
  const onChange = vi.fn()
  render(<FilterPills label="Filtrar jogadores" options={options} value="active" onChange={onChange} disabled />)
  const pills = screen.getAllByRole("button")
  pills[1]!.focus()
  fireEvent.click(pills[1]!)

  expect(onChange).not.toHaveBeenCalled()
  expect(document.activeElement).toBe(pills[1])
  expect(pills.map((pill) => pill.getAttribute("aria-disabled"))).toEqual(["true", "true", "true"])
  expect(pills[0]!.getAttribute("aria-pressed")).toBe("true")
})

it("never leaves the list without a filter", () => {
  const onChange = renderPills()

  fireEvent.click(screen.getByRole("button", { name: "Ativos 19" }))

  expect(onChange).not.toHaveBeenCalled()
})

it("moves between the pills with the arrow keys", async () => {
  renderPills()
  const first = screen.getByRole("button", { name: "Ativos 19" })
  first.focus()

  fireEvent.keyDown(first, { key: "ArrowRight" })

  await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Lesionados 0" })))
})
