import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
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

it("offers the suggested color with the error, and gives the focus back to the code", () => {
  const onChange = vi.fn()
  render(
    <ColorPicker label="Cor" palette={palette} swatch="dot" value="#F2C200" onChange={onChange} error="Essa cor some." suggestion="#A88700" />
  )

  fireEvent.click(screen.getByRole("button", { name: "Usar esta" }))

  expect(screen.getByText("#A88700")).toBeDefined()
  expect(onChange).toHaveBeenCalledExactlyOnceWith("#A88700")
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Cor personalizada" }))
})

it("draws the palette as vests unless told otherwise, and never offers a color without an error", () => {
  render(<ColorPicker label="Cor" palette={palette} value="#F2C200" onChange={() => {}} suggestion="#A88700" />)

  expect(screen.getByRole("button", { name: "Amarelo" }).querySelector("svg")).not.toBeNull()
  expect(screen.queryByRole("button", { name: "Usar esta" })).toBeNull()
})

it.each([
  ["#f2c200", "#F2C200"],
  [" 2e9e4f ", "#2E9E4F"],
  ["azul", "azul"],
  ["#FFF", "#FFF"],
])("reads %j as %j", (typed, hex) => {
  expect(toHex(typed)).toBe(hex)
})

it("takes no other color while it is disabled, and keeps the focus of who was on the code", () => {
  const onChange = vi.fn()
  const picker = (disabled: boolean) => (
    <ColorPicker
      label="Cor"
      palette={palette}
      value="#F2C200"
      onChange={onChange}
      error="Essa cor some."
      suggestion="#A88700"
      disabled={disabled}
    />
  )
  const { rerender } = render(picker(false))
  const code = screen.getByRole<HTMLInputElement>("textbox", { name: "Cor personalizada" })
  code.focus()

  rerender(picker(true))

  expect(screen.getByRole("group", { name: "Cor" }).getAttribute("aria-disabled")).toBe("true")
  expect(screen.getAllByRole("button").every((button) => button.hasAttribute("disabled"))).toBe(true)
  expect(screen.getByLabelText("Escolher no seletor de cores").hasAttribute("disabled")).toBe(true)
  expect(code.readOnly).toBe(true)
  expect(document.activeElement).toBe(code)
  screen.getAllByRole("button").forEach((button) => fireEvent.click(button))
  expect(onChange).not.toHaveBeenCalled()

  rerender(picker(false))
  expect(screen.getByRole("group", { name: "Cor" }).hasAttribute("aria-disabled")).toBe(false)
  expect(code.readOnly).toBe(false)
})

describe("taking the color away", () => {
  const remove = () => screen.queryByRole("button", { name: "Tirar cor" })

  function Picker({ saved, onRemove = () => {}, disabled }: { saved: string; onRemove?: () => void; disabled?: boolean }) {
    const [value, setValue] = useState(saved)
    return (
      <ColorPicker
        label="Cor"
        palette={palette}
        value={value}
        onChange={setValue}
        onRemove={() => {
          setValue("")
          onRemove()
        }}
        disabled={disabled}
      />
    )
  }

  it("is offered only while there is one, and keeps the focus in the field", () => {
    render(<Picker saved="#D93636" />)

    fireEvent.click(remove()!)

    expect(remove()).toBeNull()
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Cor personalizada" }).value).toBe("")
    expect(screen.getByRole("button", { name: "Vermelho" }).getAttribute("aria-pressed")).toBe("false")
    expect(document.activeElement).toBe(screen.getByLabelText("Escolher no seletor de cores"))
  })

  it("comes with a color that was just chosen, and not with a blank text", () => {
    render(<Picker saved="" />)
    const code = screen.getByRole("textbox", { name: "Cor personalizada" })
    fireEvent.change(code, { target: { value: "  " } })
    expect(remove()).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Amarelo" }))

    expect(remove()).not.toBeNull()
  })

  it("is locked with the field, and is not offered by a screen that does not take it", () => {
    const onRemove = vi.fn()
    const { rerender } = render(<Picker saved="#D93636" onRemove={onRemove} disabled />)
    fireEvent.click(remove()!)
    expect(onRemove).not.toHaveBeenCalled()

    rerender(<ColorPicker label="Cor" palette={palette} value="#D93636" onChange={() => {}} />)
    expect(remove()).toBeNull()
  })
})
