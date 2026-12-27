import * as React from "react"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { iconPath } from "@meujogo/ui/icons"
import { OptionCard, OptionCardGroup } from "./option-card.tsx"

afterEach(cleanup)

function setUp({ initial, disabled }: { initial?: string; disabled?: boolean } = {}) {
  const onChange = vi.fn()
  function Controlled() {
    const [value, setValue] = React.useState(initial)
    return (
      <OptionCardGroup
        aria-label="Goleiros"
        value={value}
        onChange={(next) => {
          onChange(next)
          setValue(next)
        }}
        disabled={disabled}
      >
        <OptionCard value="fixed" icon={iconPath("goalkeeper")} title="Fixo por lado" description="Cada um num lado." />
        <OptionCard value="per_team" icon={iconPath("goalkeeper")} title="Um por time" description="Roda com o time." />
        <OptionCard value="none" icon={iconPath("goalkeeper")} title="Sem goleiro fixo" />
      </OptionCardGroup>
    )
  }
  render(<Controlled />)
  return onChange
}

const card = (name: string) => screen.getByRole("radio", { name })
const checked = () =>
  screen.getAllByRole("radio").flatMap((radio, index) => (radio.getAttribute("aria-checked") === "true" ? [index] : []))

it("names the group and each option, with the description apart", () => {
  setUp({ initial: "per_team" })

  expect(screen.getByRole("radiogroup", { name: "Goleiros" })).toBeDefined()
  const describedBy = card("Fixo por lado").getAttribute("aria-describedby") ?? ""
  expect(document.getElementById(describedBy)?.textContent).toBe("Cada um num lado.")
  expect(card("Sem goleiro fixo").hasAttribute("aria-describedby")).toBe(false)
  expect(checked()).toEqual([1])
})

it("can start with nothing chosen", () => {
  setUp()

  expect(checked()).toEqual([])
})

it("chooses with a tap anywhere on the card", () => {
  const onChange = setUp({ initial: "fixed" })

  fireEvent.click(screen.getByText("Roda com o time."))

  expect(onChange).toHaveBeenCalledExactlyOnceWith("per_team")
  expect(checked()).toEqual([1])
})

it("chooses with the arrows, with a single stop for Tab", async () => {
  const onChange = setUp({ initial: "fixed" })
  expect(screen.getAllByRole("radio").map((radio) => radio.tabIndex)).toEqual([0, -1, -1])

  card("Fixo por lado").focus()
  fireEvent.keyDown(card("Fixo por lado"), { key: "ArrowDown" })

  await waitFor(() => expect(document.activeElement).toBe(card("Um por time")))
  expect(onChange).toHaveBeenCalledExactlyOnceWith("per_team")
})

it("does not change while it is disabled", () => {
  const onChange = setUp({ initial: "fixed", disabled: true })

  fireEvent.click(card("Um por time"))

  expect(onChange).not.toHaveBeenCalled()
  expect(card("Um por time").getAttribute("aria-disabled")).toBe("true")
})
