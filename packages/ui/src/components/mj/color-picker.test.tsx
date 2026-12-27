import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { ColorPicker, toHex } from "./color-picker.tsx"

afterEach(cleanup)

const palette = [
  { name: "Amarelo", hex: "#F2C200" },
  { name: "Vermelho", hex: "#D93636" },
]

it("writes the name of every color and marks the chosen one", () => {
  render(<ColorPicker label="Cor" palette={palette} value="#d93636" onChange={() => {}} />)

  expect(screen.getByRole("group", { name: "Cor" })).toBeDefined()
  expect(screen.getByRole("button", { name: "Vermelho" }).getAttribute("aria-pressed")).toBe("true")
  expect(screen.getByRole("button", { name: "Amarelo" }).getAttribute("aria-pressed")).toBe("false")
})

it("reports a color of the palette, a typed one and one of the browser", () => {
  const onChange = vi.fn()
  render(<ColorPicker label="Cor" palette={palette} value="" onChange={onChange} />)

  fireEvent.click(screen.getByRole("button", { name: "Amarelo" }))
  fireEvent.change(screen.getByRole("textbox", { name: "Cor personalizada" }), { target: { value: "2e9e4f" } })
  fireEvent.change(screen.getByLabelText("Escolher no seletor de cores"), { target: { value: "#0a1a3a" } })

  expect(onChange.mock.calls).toEqual([["#F2C200"], ["2e9e4f"], ["#0A1A3A"]])
})

it("does not offer a color that is already taken, and says so", () => {
  const onChange = vi.fn()
  render(<ColorPicker label="Cor" palette={palette} taken={["#F2C200"]} value="" onChange={onChange} />)

  const yellow = screen.getByRole("button", { name: "Amarelo Na lista" })
  fireEvent.click(yellow)

  expect(yellow.hasAttribute("disabled")).toBe(true)
  expect(onChange).not.toHaveBeenCalled()
})

it("links the error to the field of the code", () => {
  render(<ColorPicker label="Cor" palette={palette} value="azul" onChange={() => {}} error="Escolha uma cor válida." />)

  const field = screen.getByRole("textbox", { name: "Cor personalizada" })
  expect(field.getAttribute("aria-invalid")).toBe("true")
  expect(field.getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id)
})

it.each([
  ["#f2c200", "#F2C200"],
  [" 2e9e4f ", "#2E9E4F"],
  ["azul", "azul"],
  ["#FFF", "#FFF"],
])("reads %j as %j", (typed, hex) => {
  expect(toHex(typed)).toBe(hex)
})
