import { cleanup, render } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { iconPath } from "@meujogo/ui/icons"
import { Vest } from "./vest.tsx"

afterEach(cleanup)

function drawn(vest: React.ReactElement) {
  const paths = [...render(vest).container.querySelectorAll("path")]
  const outlines = paths.filter((path) => path.getAttribute("d") === iconPath("vest-outline"))
  return { fill: paths[0]?.getAttribute("fill"), outlines: outlines.map((path) => path.dataset.theme) }
}

it("draws a named color with its token", () => {
  expect(drawn(<Vest color="red" />)).toEqual({ fill: "currentColor", outlines: [] })
})

it.each([
  ["a color that shows on both themes", "#2E9E4F", []],
  ["the yellow of the palette", "#F2C200", []],
  ["white, which vanishes on the light theme", "#FFFFFF", ["light"]],
  ["a cream, which vanishes on the light theme", "#FFF6D6", ["light"]],
  ["black, which vanishes on the dark theme", "#1C1426", ["dark"]],
  ["a navy, which vanishes on the dark theme", "#0A1A3A", ["dark"]],
])("draws any hex, with an outline only for %s", (_, hex, outlines) => {
  expect(drawn(<Vest hex={hex} />)).toEqual({ fill: hex, outlines })
})

it.each([
  [true, ["both"]],
  [false, []],
])("obeys outline=%s over the color", (outline, outlines) => {
  expect(drawn(<Vest hex="#FFFFFF" outline={outline} />).outlines).toEqual(outlines)
})

it.each([
  ["yellow", "#F2C200", []],
  ["white", "#FFFFFF", []],
  ["blue", "#2F6FD6", []],
  ["black", "#1C1426", ["hero"]],
  ["the purple of the hero", "#5B2A9E", ["hero"]],
  ["a violet", "#7A4FC0", ["hero"]],
])("over the hero, draws %s with an outline only when it vanishes there", (_, hex, outlines) => {
  expect(drawn(<Vest hex={hex} onHero />).outlines).toEqual(outlines)
})

it("measures a named color over the hero as well", () => {
  expect(drawn(<Vest color="black" onHero />).outlines).toEqual(["hero"])
  expect(drawn(<Vest color="red" onHero />).outlines).toEqual([])
})
