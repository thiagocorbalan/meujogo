export type AppBackground = "light" | "dark"

export const APP_BACKGROUNDS: Readonly<Record<AppBackground, string>> = {
  light: "#F6F4F8",
  dark: "#14101A",
}

export const INITIALS_COLORS = { light: "#FFFFFF", dark: "#1C1426" } as const

/** The minimum of WCAG for graphics, compared without rounding. */
const MINIMUM_CONTRAST = 3

const HEX_COLOR = /^#[0-9A-F]{6}$/i
const HIGHEST_CHANNEL = 255

type Rgb = readonly [red: number, green: number, blue: number]

const BLACK: Rgb = [0, 0, 0]
const WHITE: Rgb = [HIGHEST_CHANNEL, HIGHEST_CHANNEL, HIGHEST_CHANNEL]

/** `null` when the color has enough contrast on both backgrounds of the app. */
export function accentColorFadesOn(color: string): AppBackground | null {
  if (contrast(color, APP_BACKGROUNDS.light) < MINIMUM_CONTRAST) return "light"
  if (contrast(color, APP_BACKGROUNDS.dark) < MINIMUM_CONTRAST) return "dark"
  return null
}

/**
 * The color itself when it passes. Otherwise, the first shade or tint of it that does.
 * Black and white keep the hue, and keep a pale color pale.
 */
export function suggestAccentColor(color: string): string {
  const background = accentColorFadesOn(color)
  if (!background) return color
  const original = parseHex(color)
  const target = background === "light" ? BLACK : WHITE
  for (let step = 1; step <= HIGHEST_CHANNEL; step += 1) {
    const candidate = toHex(mix(original, target, step / HIGHEST_CHANNEL))
    if (!accentColorFadesOn(candidate)) return candidate
  }
  throw new Error(`No accent color near ${color}`)
}

/** The initials that stand out the most over the color. */
export function initialsColorOn(color: string): string {
  const { light, dark } = INITIALS_COLORS
  return contrast(color, light) >= contrast(color, dark) ? light : dark
}

function contrast(one: string, other: string): number {
  const first = luminance(parseHex(one))
  const second = luminance(parseHex(other))
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

function luminance([red, green, blue]: Rgb): number {
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
}

function linear(channel: number): number {
  const value = channel / HIGHEST_CHANNEL
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

function mix(color: Rgb, target: Rgb, amount: number): Rgb {
  const channel = (index: 0 | 1 | 2) =>
    Math.round(color[index] + (target[index] - color[index]) * amount)
  return [channel(0), channel(1), channel(2)]
}

function parseHex(color: string): Rgb {
  if (!HEX_COLOR.test(color)) {
    throw new RangeError(`color must be #RRGGBB, got ${color}`)
  }
  const channel = (start: number) => parseInt(color.slice(start, start + 2), 16)
  return [channel(1), channel(3), channel(5)]
}

function toHex(color: Rgb): string {
  const channels = color.map((value) => value.toString(16).padStart(2, "0"))
  return `#${channels.join("")}`.toUpperCase()
}
