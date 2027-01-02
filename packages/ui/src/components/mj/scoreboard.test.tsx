import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { iconPath } from "@meujogo/ui/icons"
import { Scoreboard, type Scorer } from "./scoreboard.tsx"

afterEach(cleanup)

it("shows both teams in the free colors of the group, and the score", () => {
  const { container } = render(
    <Scoreboard
      home={{ hex: "#FFFFFF", name: "Time Branco", goals: 1, scorers: [] }}
      away={{ hex: "#000000", name: "Time Preto", goals: 0 }}
      onShowScorers={vi.fn()}
    />
  )

  const vests = [...container.querySelectorAll("[data-slot=vest]")]
  expect(vests.map((vest) => vest.getAttribute("data-color"))).toEqual(["#FFFFFF", "#000000"])
  expect(screen.getByLabelText("Time Branco 1, Time Preto 0").textContent).toBe("1 × 0")
})

/** The circle of the vest over each end of the gradient of the hero, `#2E0B57` and `#5B2A9E`: white at 12%, or solid. */
const CIRCLES = { "bg-on-hero-12": ["#47286B", "#6F44AA"], "bg-white": ["#FFFFFF", "#FFFFFF"] }

/** At the end of the gradient where it shows the least. */
function worstContrast(hex: string) {
  const { container, unmount } = render(
    <Scoreboard home={{ hex, name: "Um", goals: 0 }} away={{ hex: "#F2C200", name: "Outro", goals: 0 }} onShowScorers={vi.fn()} />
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
    <Scoreboard home={{ color: "black", name: "Time Preto", goals: 0 }} away={{ color: "white", name: "Time Branco", goals: 0 }} onShowScorers={vi.fn()} />
  )

  expect(container.querySelector(`path[d="${iconPath("vest-outline")}"]`)).toBeNull()
})

describe("the scorers", () => {
  const scorer = (name: string, ...goals: Scorer["goals"]): Scorer => ({ id: name, name, goals })
  const crowd = (count: number) => Array.from({ length: count }, (_, index) => scorer(`Jogador ${String(index + 1)}`, { minute: "2'" }))

  function show(scorers: Scorer[]) {
    const onShowScorers = vi.fn()
    render(
      <Scoreboard
        home={{ color: "black", name: "Time Preto", goals: scorers.length, scorers }}
        away={{ color: "yellow", name: "Time Amarelo", goals: 0 }}
        onShowScorers={onShowScorers}
      />
    )
    return onShowScorers
  }
  const linesOf = () => within(screen.getByRole("list", { name: "Gols do Time Preto" })).getAllByRole("listitem")

  it.each<[string, Scorer["goals"], string]>([
    ["the minutes together", [{ minute: "2'" }, { minute: "7'" }, { minute: "12'" }], "Guga 2', 7', 12'"],
    ["the penalty by its minute", [{ minute: "5'", mark: "pen" }, { minute: "9'" }], "Guga 5' pen, 9'"],
    ["only the name without the minute of the only goal", [{}], "Guga"],
    ["the penalty without its minute", [{ mark: "pen" }], "Guga pen"],
    ["the goal without a minute among others", [{ minute: "2'" }, {}], "Guga 2', —sem minuto"],
  ])("have %s", (_, goals, text) => {
    show([scorer("Guga", ...goals)])

    expect(linesOf().map(({ textContent }) => textContent)).toEqual([text])
  })

  it("take a line each, cut on the screen and whole for a screen reader", () => {
    const name = "a".repeat(60)
    show([scorer(name, { minute: "2'" }), scorer("Guga", { minute: "3'" })])

    expect(linesOf().map(({ textContent }) => textContent)).toEqual([`${name} 2'`, "Guga 3'"])
    expect(screen.getByText(`${name} 2'`).classList.contains("truncate")).toBe(true)
  })

  it("keep the height of three lines, with any number of them", () => {
    const heights = [0, 1, 3, 10].map((count) => {
      show(crowd(count))
      const areas = [...document.querySelectorAll("[data-slot=scorers]")]
      const classes = areas.map((area) => [...area.classList].filter((name) => /^(min-|max-)?h-/.test(name)))
      cleanup()
      return classes
    })

    expect(heights).toEqual(Array(4).fill([["h-12"], ["h-12"]]))
  })

  it("up to three, are not a button", () => {
    show(crowd(3))

    expect(linesOf()).toHaveLength(3)
    expect(screen.queryByRole("button")).toBeNull()
    expect(screen.queryByText(/^\+/)).toBeNull()
  })

  it.each([
    [4, "+1", "Mais 1 autor de gols do Time Preto, ver na linha do tempo"],
    [5, "+2", "Mais 2 autores de gols do Time Preto, ver na linha do tempo"],
  ])("of %i, show three and how many are left, which leads to all of them", (count, more, name) => {
    const onShowScorers = show(crowd(count))
    expect(linesOf()).toHaveLength(3)
    expect(screen.getByText(more).classList.contains("shrink-0")).toBe(true)
    fireEvent.click(screen.getByRole("button", { name }))

    expect(onShowScorers).toHaveBeenCalledOnce()
  })
})

it("gives the names the same width with any score, so that the height does not change with it", () => {
  const boardWith = (home: number, away: number) => {
    const { container, unmount } = render(
      <Scoreboard
        home={{ color: "yellow", name: "Time Amarelo", goals: home }}
        away={{ color: "white", name: "Time Branco", goals: away }}
        onShowScorers={vi.fn()}
      />
    )
    const { className } = container.querySelector("[data-slot=scoreboard]")!
    unmount()
    return className
  }

  expect(boardWith(0, 0)).not.toMatch(/auto/)
  expect(new Set([boardWith(0, 0), boardWith(1, 1), boardWith(20, 18), boardWith(99, 99)]).size).toBe(1)
})
