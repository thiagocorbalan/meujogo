import * as React from "react"
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { NumberStepper, type NumberStepperProps } from "./number-stepper.tsx"

afterEach(cleanup)

const LABEL = "Jogadores de linha"

function setUp(props: Partial<NumberStepperProps> = {}) {
  const onChange = vi.fn()
  const onCommit = vi.fn()
  function Controlled() {
    const [value, setValue] = React.useState(props.value === undefined ? 4 : props.value)
    return (
      <NumberStepper
        label={LABEL}
        min={3}
        max={11}
        {...props}
        value={value}
        onChange={(next) => {
          onChange(next)
          setValue(next)
        }}
        onCommit={onCommit}
      />
    )
  }
  render(<Controlled />)
  return { onChange, onCommit }
}

const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: LABEL })
const less = () => screen.getByRole<HTMLButtonElement>("button", { name: `Diminuir ${LABEL}` })
const more = () => screen.getByRole<HTMLButtonElement>("button", { name: `Aumentar ${LABEL}` })
const type = (value: string) => fireEvent.change(field(), { target: { value } })

it("counts one by one with the buttons", () => {
  const { onChange } = setUp()

  fireEvent.click(more())
  fireEvent.click(more())
  fireEvent.click(less())

  expect(onChange.mock.calls).toEqual([[5], [6], [5]])
  expect(field().value).toBe("5")
})

it("counts with the arrows and goes to the limits with Home and End", () => {
  setUp()
  const press = (key: string) => {
    fireEvent.keyDown(field(), { key })
    return field().value
  }

  expect(["ArrowUp", "ArrowDown", "ArrowDown", "End", "ArrowUp", "Home", "ArrowDown"].map(press)).toEqual([
    "5",
    "4",
    "3",
    "11",
    "11",
    "3",
    "3",
  ])
})

it("stops each button at its limit", () => {
  setUp({ value: 3 })
  expect([less().disabled, more().disabled]).toEqual([true, false])

  fireEvent.keyDown(field(), { key: "End" })
  expect([less().disabled, more().disabled]).toEqual([false, true])
})

it.each(["2", "12", "0", "300"])("keeps %s, out of the range, as it was typed", (typed) => {
  const { onChange, onCommit } = setUp()

  type(typed)
  expect(onCommit).not.toHaveBeenCalled()
  fireEvent.blur(field())

  expect(field().value).toBe(typed)
  expect(onChange.mock.calls).toEqual([[Number(typed)]])
  expect(onCommit).toHaveBeenCalledExactlyOnceWith(Number(typed))
})

it("steps back into the range from a number out of it", () => {
  setUp()

  type("40")
  expect(more().disabled).toBe(true)
  fireEvent.click(less())
  expect(field().value).toBe("11")

  type("1")
  expect(less().disabled).toBe(true)
  fireEvent.click(more())
  expect(field().value).toBe("3")
})

it("reports an empty field as no number", () => {
  const { onChange, onCommit } = setUp()

  type("")
  fireEvent.blur(field())

  expect(field().value).toBe("")
  expect(onChange).toHaveBeenLastCalledWith(null)
  expect(onCommit).toHaveBeenCalledExactlyOnceWith(null)
})

const NOT_INTEGERS = ["3,5", "3.5", "-4", "+4", ",", "abc", "4 min", "9".repeat(400)]

it.each(NOT_INTEGERS)("keeps %j as it was typed, and reports no number", (typed) => {
  const { onChange, onCommit } = setUp({ value: 7 })

  type("3")
  type(typed)
  expect(onChange).toHaveBeenLastCalledWith(null)
  expect(onCommit).not.toHaveBeenCalled()
  fireEvent.blur(field())

  expect(field().value).toBe(typed)
  expect(onChange).toHaveBeenLastCalledWith(null)
  expect(onCommit).toHaveBeenCalledExactlyOnceWith(null)
})

it.each([",", ".", "-", "a"])("lets the browser type %j, instead of dropping it from the middle of a number", (key) => {
  setUp()

  expect(fireEvent.keyDown(field(), { key })).toBe(true)
})

it("lets the browser paste, so that the text goes through the same check", () => {
  const { onChange } = setUp()
  const paste = createEvent.paste(field(), { clipboardData: { getData: () => "3,5" } })

  expect(fireEvent(field(), paste)).toBe(true)
  expect(onChange).not.toHaveBeenCalled()
})

it("goes back to a number by erasing what is not one", () => {
  const { onChange, onCommit } = setUp()

  for (const typed of ["3,5", "3,", "3"]) type(typed)
  fireEvent.blur(field())

  expect(field().value).toBe("3")
  expect(onChange).toHaveBeenLastCalledWith(3)
  expect(onCommit).toHaveBeenLastCalledWith(3)
})

it("goes back to a number with the buttons and the arrows", () => {
  const { onChange } = setUp()

  type("abc")
  fireEvent.blur(field())
  fireEvent.click(more())
  expect(onChange).toHaveBeenLastCalledWith(Number(field().value))
  expect(Number(field().value)).toBeGreaterThanOrEqual(3)

  type("4,5")
  fireEvent.keyDown(field(), { key: "End" })
  expect(field().value).toBe("11")
})

it("gives way to a number that comes from outside", () => {
  const props = { label: LABEL, min: 3, max: 11, onChange: () => {} }
  const { rerender } = render(<NumberStepper {...props} value={4} />)
  type("4,5")
  rerender(<NumberStepper {...props} value={null} />)
  fireEvent.blur(field())
  rerender(<NumberStepper {...props} value={6} />)

  expect(field().value).toBe("6")
})

it("ties the help and the error to the field", () => {
  setUp({ description: "De 3 a 11.", error: "Use um número inteiro, entre 3 e 11." })

  const ids = field().getAttribute("aria-describedby")?.split(" ") ?? []
  expect(ids.map((id) => document.getElementById(id)?.textContent)).toEqual(["De 3 a 11.", "Use um número inteiro, entre 3 e 11."])
  expect(field().getAttribute("aria-invalid")).toBe("true")
  expect(screen.getByRole("alert").textContent).toBe("Use um número inteiro, entre 3 e 11.")
})

it("describes nothing without help or error", () => {
  setUp()

  expect(field().hasAttribute("aria-describedby")).toBe(false)
  expect(field().hasAttribute("aria-invalid")).toBe(false)
})

it("does not read English to who uses a screen reader", () => {
  setUp()

  expect(field().getAttribute("aria-roledescription")).toBeNull()
})

it("keeps the number while it is read only", () => {
  const { onChange } = setUp({ readOnly: true })

  fireEvent.click(more())
  fireEvent.keyDown(field(), { key: "ArrowUp" })

  expect([less().disabled, more().disabled, field().readOnly]).toEqual([true, true, true])
  expect(onChange).not.toHaveBeenCalled()
})
