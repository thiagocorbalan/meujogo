import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { iconPath } from "@meujogo/ui/icons"
import { Scoreboard } from "./scoreboard.tsx"

afterEach(cleanup)

it("shows both teams in the free colors of the group, and the score", () => {
  const { container } = render(
    <Scoreboard
      home={{ hex: "#FFFFFF", name: "Time Branco", goals: 1, scorers: ["Guga 2'"] }}
      away={{ hex: "#000000", name: "Time Preto", goals: 0 }}
    />
  )

  const vests = [...container.querySelectorAll("[data-slot=vest]")]
  expect(vests.map((vest) => vest.getAttribute("data-color"))).toEqual(["#FFFFFF", "#000000"])
  expect(screen.getByLabelText("Time Branco 1, Time Preto 0").textContent).toBe("1 × 0")
  expect(screen.getByText("Guga 2'")).toBeTruthy()
})

/** The circle of the vest over each end of the gradient of the hero, `#2E0B57` and `#5B2A9E`: white at 12%, or solid. */
const CIRCLES = { "bg-on-hero-12": ["#47286B", "#6F44AA"], "bg-white": ["#FFFFFF", "#FFFFFF"] }

/** At the end of the gradient where it shows the least. */
function worstContrast(hex: string) {
  const { container, unmount } = render(
    <Scoreboard home={{ hex, name: "Um", goals: 0 }} away={{ hex: "#F2C200", name: "Outro", goals: 0 }} />
  )
  const circle = container.querySelector("[data-slot=vest]")!.parentElement!
  const ends = Object.entries(CIRCLES).find(([name]) => circle.classList.contains(name))![1]
  unmount()
  return Math.min(...ends.map((end) => contrast(hex, end)))
}

const contrast = (one: string, other: string) => {
  const [darker, lighter] = [luminance(one), luminance(other)].sort((a, b) => a - b) as [number, number]
  return (lighter + 0.05) / (darker + 0.05)
}

const luminance = (hex: string) => {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

it.each([
  ["the black of the palette", "#1C1426"],
  ["black", "#000000"],
  ["navy", "#0A1A3A"],
  ["wine", "#5B1A2E"],
  ["the purple of the hero", "#5B2A9E"],
  ["the color of the circle itself", "#6F44AA"],
  ["a violet", "#7A4FC0"],
  ["a mid gray", "#666666"],
])("shows %s at 3:1 or more on both ends of the hero", (_, hex) => {
  expect(worstContrast(hex)).toBeGreaterThanOrEqual(3)
})

it("loses no free color on the circle that it gets", () => {
  const channels = ["00", "40", "80", "BF", "FF"]
  const colors = channels.flatMap((red) => channels.flatMap((green) => channels.map((blue) => `#${red}${green}${blue}`)))

  expect(colors.filter((hex) => worstContrast(hex) < 1.3)).toEqual([])
})

it("draws no vest with an outline", () => {
  const { container } = render(
    <Scoreboard home={{ color: "black", name: "Time Preto", goals: 0 }} away={{ color: "white", name: "Time Branco", goals: 0 }} />
  )

  expect(container.querySelector(`path[d="${iconPath("vest-outline")}"]`)).toBeNull()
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
