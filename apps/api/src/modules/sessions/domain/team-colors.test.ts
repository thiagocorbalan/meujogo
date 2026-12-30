import { describe, expect, it } from "vitest"
import { teamColorsOf } from "./team-colors.js"

const YELLOW = { name: "Amarelo", hex: "#F2C200" }
const RED = { name: "Vermelho", hex: "#D93636" }
const BLUE = { name: "Azul", hex: "#2F6FD6" }
const GREEN = { name: "Verde", hex: "#2E9E4F" }
const PALETTE = [YELLOW, RED, BLUE, GREEN]

const colorsOf = (
  vests: readonly { name: string; hex: string; isDefault: boolean }[],
  amount: number
) => teamColorsOf(vests, PALETTE, amount).map(({ name }) => name)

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
      { name: "azul", hex: "#0000FF", isDefault: true },
    ]

    expect(colorsOf(vests, 4)).toEqual(["Gema", "azul", "Vermelho", "Verde"])
  })
})
