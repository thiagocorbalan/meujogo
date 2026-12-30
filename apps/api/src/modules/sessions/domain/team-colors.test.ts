import { describe, expect, it } from "vitest"
import { VestAlreadyTakenError } from "./session-errors.js"
import {
  nextFreeColor,
  requireDifferentColors,
  teamColorsOf,
} from "./team-colors.js"

const YELLOW = { name: "Amarelo", hex: "#F2C200" }
const RED = { name: "Vermelho", hex: "#D93636" }
const BLUE = { name: "Azul", hex: "#2F6FD6" }
const GREEN = { name: "Verde", hex: "#2E9E4F" }
const PALETTE = [YELLOW, RED, BLUE, GREEN]

const comparableName = (name: string) => name.trim().toLowerCase()

const colorsOf = (
  vests: readonly { name: string; hex: string; isDefault: boolean }[],
  amount: number
) =>
  teamColorsOf({
    vestSet: vests,
    palette: PALETTE,
    teamCount: amount,
    comparableName,
  }).map(({ name }) => name)

describe("teamColorsOf (RN-045)", () => {
  it("follows the order of the default colors of the venue, wherever the extras are", () => {
    const vests = [
      { ...GREEN, isDefault: false },
      { ...BLUE, isDefault: true },
      { ...YELLOW, isDefault: true },
      { ...RED, isDefault: true },
    ]

    expect(colorsOf(vests, 2)).toEqual(["Azul", "Amarelo"])
  })

  it("completes with the extras, and then with the palette", () => {
    const vests = [
      { ...RED, isDefault: true },
      { ...GREEN, isDefault: false },
    ]

    expect(colorsOf(vests, 4)).toEqual(["Vermelho", "Verde", "Amarelo", "Azul"])
  })

  it("repeats neither a color nor a name", () => {
    const vests = [
      { name: "Gema", hex: YELLOW.hex, isDefault: true },
      { name: "azul ", hex: "#0000FF", isDefault: true },
    ]

    expect(colorsOf(vests, 4)).toEqual(["Gema", "azul ", "Vermelho", "Verde"])
  })
})

describe("requireDifferentColors (RN-048)", () => {
  const team = (color: { name: string; hex: string }) => ({
    name: `Time ${color.name}`,
    color,
  })
  const requireOf = (...colors: { name: string; hex: string }[]) =>
    requireDifferentColors(colors.map(team), comparableName)

  it("accepts teams with different colors", () => {
    expect(() => requireOf(YELLOW, RED, BLUE)).not.toThrow()
  })

  it.each([
    ["color", { name: "Gema", hex: YELLOW.hex }],
    ["name", { name: " AMARELO", hex: "#FFFF00" }],
  ])("names the first team with the same %s", (_what, color) => {
    expect(() => requireOf(YELLOW, RED, color)).toThrow(
      expect.objectContaining({
        code: new VestAlreadyTakenError("").code,
        details: { teamName: "Time Amarelo" },
      })
    )
  })
})

describe("nextFreeColor (RN-098)", () => {
  const next = (
    inUse: readonly { name: string; hex: string }[],
    vestSet = [
      { ...GREEN, isDefault: false },
      { ...YELLOW, isDefault: true },
    ]
  ) =>
    nextFreeColor({
      vestSet,
      palette: PALETTE,
      teams: inUse.map((color) => ({ name: `Time ${color.name}`, color })),
      comparableName,
    })

  it("tries the default colors, then the extras, then the palette", () => {
    expect(next([RED])).toEqual(YELLOW)
    expect(next([YELLOW])).toEqual(GREEN)
    expect(next([YELLOW, GREEN])).toEqual(RED)
  })

  it("skips what looks like a color in use", () => {
    expect(next([{ name: " amarelo", hex: "#000000" }])).toEqual(GREEN)
    expect(next([{ name: "Ouro", hex: YELLOW.hex }])).toEqual(GREEN)
    expect(next(PALETTE)).toBeNull()
  })
})
