import { accentColorFadesOn } from "@meujogo/engines"
import { expect, test } from "vitest"
import { ACCENT_PALETTE } from "./accent-palette"

test("RN-015: every color of the palette stands out on both backgrounds of the app", () => {
  expect(ACCENT_PALETTE.filter(({ hex }) => accentColorFadesOn(hex) !== null)).toEqual([])
})

test("no color or name comes twice", () => {
  const values = ACCENT_PALETTE.flatMap(({ name, hex }) => [name, hex])
  expect(new Set(values).size).toBe(values.length)
})
