import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { Scoreboard } from "./scoreboard.tsx"

afterEach(cleanup)

const vestsOf = (container: HTMLElement) =>
  [...container.querySelectorAll("[data-slot=vest]")].map((vest) => [
    vest.getAttribute("data-color"),
    vest.querySelectorAll("[data-theme]").length,
  ])

it("shows both teams in the free colors of the group, with the dark one still visible on the purple", () => {
  const { container } = render(
    <Scoreboard
      home={{ hex: "#FFFFFF", name: "Time Branco", goals: 1, scorers: ["Guga 2'"] }}
      away={{ hex: "#000000", name: "Time Preto", goals: 0 }}
    />
  )

  expect(vestsOf(container)).toEqual([
    ["#FFFFFF", 0],
    ["#000000", 1],
  ])
  expect(screen.getByLabelText("Time Branco 1, Time Preto 0").textContent).toBe("1 × 0")
  expect(screen.getByText("Guga 2'")).toBeTruthy()
})

it("breaks a name without spaces instead of cutting it", () => {
  const scorer = `${"a".repeat(60)} 2'`
  render(
    <Scoreboard
      home={{ hex: "#FFFFFF", name: "Time Branco", goals: 1, scorers: [scorer] }}
      away={{ hex: "#000000", name: "Time Preto", goals: 0 }}
    />
  )

  expect(screen.getByText(scorer).closest(".wrap-anywhere")).toBeTruthy()
})
