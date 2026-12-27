import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { SwitchField } from "./switch-field.tsx"

afterEach(cleanup)

it("names the switch, describes it and tells the new value", () => {
  const onChange = vi.fn()
  render(<SwitchField label="Aprovar quem entra" description="Novos membros esperam você liberar." isOn={false} onChange={onChange} />)

  const control = screen.getByRole("switch", { name: "Aprovar quem entra" })
  expect(control.getAttribute("aria-checked")).toBe("false")
  expect(document.getElementById(control.getAttribute("aria-describedby")!)?.textContent).toBe("Novos membros esperam você liberar.")
  fireEvent.click(control)

  expect(onChange.mock.calls[0]?.[0]).toBe(true)
})

it("does not change while disabled", () => {
  const onChange = vi.fn()
  render(<SwitchField label="Aprovar quem entra" isOn onChange={onChange} disabled />)

  fireEvent.click(screen.getByRole("switch"))

  expect(onChange).not.toHaveBeenCalled()
})
