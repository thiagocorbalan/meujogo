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

it("reports a tap on the current option when that means something", () => {
  const onChooseAgain = vi.fn()
  const onChange = vi.fn()
  render(<ChoiceField label="Posição" options={options} value="outfield" onChooseAgain={onChooseAgain} onChange={onChange} />)

  fireEvent.click(screen.getByRole("button", { name: "Linha" }))

  expect(onChooseAgain).toHaveBeenCalledOnce()
  expect(onChange).not.toHaveBeenCalled()
})

it("says whose choice it is in the name of the group", () => {
  render(<ChoiceField label="Posição" subject="Dudu" options={options} value="outfield" onChange={() => {}} />)

  expect(screen.getByRole("group", { name: "Posição, Dudu" })).toBeDefined()
  expect(screen.getByText("Posição")).toBeDefined()
})

it("describes the group with what the chosen option means", () => {
  render(<ChoiceField label="Posição" options={options} value="outfield" description="Joga na linha." onChange={() => {}} />)

  const group = screen.getByRole("group", { name: "Posição" })
  expect(document.getElementById(group.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Joga na linha.")
})
