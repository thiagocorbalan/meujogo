import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { ChoiceField } from "./choice-field.tsx"

afterEach(cleanup)

const options = [
  { value: "outfield", label: "Linha" },
  { value: "goalkeeper", label: "Goleiro" },
]

it("names the group with its label and marks the chosen option", () => {
  render(<ChoiceField label="Posição" options={options} value="outfield" onChange={() => {}} />)

  expect(screen.getByRole("group", { name: "Posição" })).toBeDefined()
  expect(screen.getByRole("button", { name: "Linha" }).getAttribute("aria-pressed")).toBe("true")
  expect(screen.getByRole("button", { name: "Goleiro" }).getAttribute("aria-pressed")).toBe("false")
})

it("reports the option that was chosen and ignores a tap on the current one", () => {
  const onChange = vi.fn()
  render(<ChoiceField label="Posição" options={options} value="outfield" onChange={onChange} />)

  fireEvent.click(screen.getByRole("button", { name: "Linha" }))
  fireEvent.click(screen.getByRole("button", { name: "Goleiro" }))

  expect(onChange).toHaveBeenCalledExactlyOnceWith("goalkeeper")
})

it("clears the choice with a second tap when it is optional", () => {
  const onChange = vi.fn()
  render(<ChoiceField label="Posição" options={options} value="outfield" onClear={onChange} onChange={() => {}} />)

  fireEvent.click(screen.getByRole("button", { name: "Linha" }))

  expect(onChange).toHaveBeenCalledOnce()
})
