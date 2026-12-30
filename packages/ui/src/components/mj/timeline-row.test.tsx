import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { iconPath } from "@meujogo/ui/icons"
import { TimelineRow } from "./timeline-row.tsx"

afterEach(cleanup)

it("tells the minute, what happened, the mark and the team", () => {
  render(
    <TimelineRow hex="#D93636" teamName="Vermelho" minute="5'" icon={iconPath("goal")} mark="pen">
      Gol de Rafa
    </TimelineRow>
  )

  const row = screen.getByRole("listitem")
  expect(row.textContent).toBe("5'Gol de Rafapen")
  expect(within(row).getByRole("img", { name: "Vermelho" })).toBeTruthy()
})

it("without a minute says so, and shows what can still be done", () => {
  render(
    <TimelineRow
      color="red"
      teamName="Vermelho"
      icon={iconPath("goal")}
      action={<button type="button">Completar assistência</button>}
    >
      Gol de Rafa
    </TimelineRow>
  )

  expect(screen.getByText("sem minuto")).toBeTruthy()
  expect(screen.getByRole("button", { name: "Completar assistência" })).toBeTruthy()
})
