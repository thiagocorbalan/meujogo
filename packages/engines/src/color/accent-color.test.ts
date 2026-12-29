import { describe, expect, it } from "vitest"
import globalsCss from "../../../ui/src/styles/globals.css?raw"
import {
  APP_BACKGROUNDS,
  INITIALS_COLORS,
  accentColorFadesOn,
  initialsColorOn,
  suggestAccentColor,
} from "./accent-color.ts"

/** One color out of 4,913, spread over the whole space. */
const SAMPLED_COLORS = channelSteps().flatMap((red) =>
  channelSteps().flatMap((green) =>
    channelSteps().map((blue) => `#${red}${green}${blue}`)
  )
)

function channelSteps(): string[] {
  return Array.from({ length: 17 }, (_, index) =>
    Math.min(index * 16, 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase()
  )
}

function channelsOf(hex: string): number[] {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16))
}

/** `null` on a gray, which has no hue. */
function hueOf(hex: string): number | null {
  const [red = 0, green = 0, blue = 0] = channelsOf(hex)
  const highest = Math.max(red, green, blue)
  const range = highest - Math.min(red, green, blue)
  if (range === 0) return null
  if (highest === red) return (60 * ((green - blue) / range) + 360) % 360
  if (highest === green) return 60 * ((blue - red) / range) + 120
  return 60 * ((red - green) / range) + 240
}

function themeToken(selector: string, name: string): string | undefined {
  const block = globalsCss.slice(globalsCss.indexOf(`${selector} {`))
  return new RegExp(`--${name}: (#[0-9A-F]{6});`).exec(block)?.[1]
}

describe("accentColorFadesOn (RN-015)", () => {
  // The ratios of these grays against each background come from the WCAG formula.
  it.each([
    ["#8D8D8D", "3.04 on light", null],
    ["#8E8E8E", "2.998 on light", "light"],
    ["#616161", "3.03 on dark", null],
    ["#606060", "2.98 on dark", "dark"],
    ["#FFFFFF", "1.09 on light", "light"],
    ["#000000", "1.12 on dark", "dark"],
    ["#F2C200", "1.54 on light", "light"],
    ["#2E0B57", "1.16 on dark", "dark"],
    ["#808080", "passing on both", null],
  ])("%s, %s: %s", (color, _ratio, background) => {
    expect(accentColorFadesOn(color)).toBe(background)
  })

  it("reads the color in any case", () => {
    expect(accentColorFadesOn("#f2c200")).toBe("light")
  })

  it.each(["", "#FFF", "808080", "#80808G", "#808080\n", "#80808080"])(
    "refuses %j",
    (color) => {
      expect(() => accentColorFadesOn(color)).toThrow(RangeError)
    }
  )
})

describe("suggestAccentColor (RN-015)", () => {
  it.each(["#808080", "#8D8D8D", "#616161", "#2f6fd6"])(
    "gives back %s, which passes",
    (color) => {
      expect(accentColorFadesOn(color)).toBeNull()
      expect(suggestAccentColor(color)).toBe(color)
    }
  )

  it.each([
    ["white", "#FFFFFF", "#8D8D8D"],
    ["a gray one step too light", "#8E8E8E", "#8D8D8D"],
    ["black", "#000000", "#616161"],
    ["a gray one step too dark", "#606060", "#616161"],
  ])("takes %s only as far as needed", (_case, color, suggestion) => {
    expect(suggestAccentColor(color)).toBe(suggestion)
  })

  it("passes on both backgrounds for every sampled color", () => {
    const refused = SAMPLED_COLORS.map(suggestAccentColor).filter(
      (color) =>
        !/^#[0-9A-F]{6}$/.test(color) || accentColorFadesOn(color) !== null
    )
    expect(refused).toEqual([])
  })

  it("keeps the hue of every sampled color", () => {
    const changed = SAMPLED_COLORS.filter((color) => {
      const hue = hueOf(color)
      const suggested = hueOf(suggestAccentColor(color))
      if (hue === null || suggested === null) return hue !== suggested
      const distance = Math.abs(hue - suggested)
      // Rounding each channel to a whole number moves the hue a little.
      return Math.min(distance, 360 - distance) > 4
    })
    expect(changed).toEqual([])
  })

  it("does not turn an almost white or almost black into a vivid color", () => {
    const rangeOf = (hex: string) =>
      Math.max(...channelsOf(hex)) - Math.min(...channelsOf(hex))

    expect(rangeOf(suggestAccentColor("#FEFFFF"))).toBeLessThanOrEqual(1)
    expect(rangeOf(suggestAccentColor("#010000"))).toBeLessThanOrEqual(1)
  })
})

describe("initialsColorOn (RN-015)", () => {
  it.each([
    ["#000000", "#FFFFFF"],
    ["#7A7A7A", "#FFFFFF"],
    ["#7B7B7B", "#FFFFFF"],
    ["#7C7C7C", "#1C1426"],
    ["#FFFFFF", "#1C1426"],
    ["#2E0B57", "#FFFFFF"],
    ["#F2C200", "#1C1426"],
  ])("over %s is %s", (color, initials) => {
    expect(initialsColorOn(color)).toBe(initials)
  })
})

describe("theme tokens", () => {
  it("are the colors of the calculation", () => {
    expect(APP_BACKGROUNDS).toEqual({
      light: themeToken(":root", "mj-bg"),
      dark: themeToken(".dark", "mj-bg"),
    })
    expect(INITIALS_COLORS.dark).toBe(themeToken(":root", "mj-fg"))
  })
})
