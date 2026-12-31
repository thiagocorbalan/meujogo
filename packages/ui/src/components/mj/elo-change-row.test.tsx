import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { EloChangeRow } from "./elo-change-row.tsx"

afterEach(cleanup)

it.each([
  ["up", 14, "+14", "Subiu"],
  ["down", -8, "−8", "Desceu"],
  ["nowhere", 0, "0", undefined],
])("tells an ELO that went %s by the sign and the arrow, and not only by the color", (_, delta, text, arrow) => {
  render(
    <ul>
      <EloChangeRow name="Guga" initials="GU" before={1200} after={1200 + delta} delta={delta} />
    </ul>
  )

  const row = screen.getByRole("listitem")
  expect(row.textContent).toContain(text)
  expect(row.textContent).toContain(`De 1200 para ${String(1200 + delta)}`)
  expect(screen.queryByRole("img")?.getAttribute("aria-label") ?? screen.queryByRole("img")?.textContent).toBe(arrow)
})
