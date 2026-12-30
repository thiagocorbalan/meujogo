import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { DateTimeField } from "./date-time-field.tsx"

afterEach(cleanup)

const day = () => screen.getByLabelText<HTMLInputElement>("Dia")
const hour = () => screen.getByLabelText<HTMLInputElement>("Hora")

function describedBy(field: HTMLElement) {
  const id = field.getAttribute("aria-describedby")
  return id ? document.getElementById(id)?.textContent : null
}

it("shows the day and the hour in the controls of the browser", () => {
  render(<DateTimeField date="2026-11-10" time="20:30" onChange={() => {}} />)

  expect([day().type, day().value]).toEqual(["date", "2026-11-10"])
  expect([hour().type, hour().value]).toEqual(["time", "20:30"])
  expect(screen.queryByRole("alert")).toBeNull()
})

it("tells only what changed", () => {
  const onChange = vi.fn()
  render(<DateTimeField date="2026-11-10" time="20:30" onChange={onChange} />)

  fireEvent.change(day(), { target: { value: "2026-11-17" } })
  fireEvent.change(hour(), { target: { value: "" } })

  expect(onChange.mock.calls).toEqual([[{ date: "2026-11-17" }], [{ time: "" }]])
})

it("ties each error to its own control", () => {
  render(<DateTimeField date="" time="20:00" onChange={() => {}} errors={{ date: "Escolha o dia." }} />)

  expect(day().getAttribute("aria-invalid")).toBe("true")
  expect(describedBy(day())).toBe("Escolha o dia.")
  expect(hour().getAttribute("aria-invalid")).toBeNull()
  expect(describedBy(hour())).toBeNull()

  cleanup()
  render(<DateTimeField date="" time="20:00" onChange={() => {}} errors={{ time: "Esse horário já tem jogo." }} />)

  expect(describedBy(hour())).toBe("Esse horário já tem jogo.")
  expect(describedBy(day())).toBeNull()
})

it("locks both controls, disabled or only for reading", () => {
  render(<DateTimeField date="" time="" onChange={() => {}} disabled />)
  expect([day().disabled, hour().disabled]).toEqual([true, true])

  cleanup()
  render(<DateTimeField date="" time="" onChange={() => {}} readOnly />)
  expect([day().readOnly, hour().readOnly]).toEqual([true, true])
})
