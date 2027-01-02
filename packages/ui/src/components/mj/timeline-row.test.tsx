import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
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
  expect(row.textContent).toBe("5'Gol de RafapenVermelho")
  expect(screen.queryByRole("img")).toBeNull()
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

it("opens what happened, apart from what can still be done with it", () => {
  const onOpen = vi.fn()
  const onComplete = vi.fn()
  render(
    <TimelineRow
      color="red"
      teamName="Vermelho"
      icon={iconPath("goal")}
      onOpen={onOpen}
      openLabel="Corrigir lance: Gol de Rafa"
      action={<button type="button" onClick={onComplete}>Completar assistência</button>}
    >
      Gol de Rafa
    </TimelineRow>
  )

  fireEvent.click(screen.getByRole("button", { name: "Completar assistência" }))
  expect(onComplete).toHaveBeenCalledOnce()
  expect(onOpen).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole("button", { name: "Corrigir lance: Gol de Rafa" }))
  expect(onOpen).toHaveBeenCalledOnce()
})

it("blocked, keeps the focus and says why, and does not open", () => {
  const onOpen = vi.fn()
  render(
    <>
      <p id="why">Precisa de internet.</p>
      <ul>
        <TimelineRow hex="#D93636" teamName="Time Vermelho" icon={iconPath("goal")} onOpen={onOpen} openLabel="Corrigir lance" blockedById="why">
          Gol de Ana
        </TimelineRow>
      </ul>
    </>
  )
  const row = screen.getByRole("button", { name: "Corrigir lance", description: "Precisa de internet." })
  fireEvent.click(row)

  expect(onOpen).not.toHaveBeenCalled()
  expect(row.getAttribute("aria-disabled")).toBe("true")
  expect(row.hasAttribute("disabled")).toBe(false)
})
