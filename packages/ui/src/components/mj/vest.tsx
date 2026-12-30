import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { iconPath } from "@meujogo/ui/icons"

type VestColor = "yellow" | "red" | "black" | "blue" | "white"

const COLORS: Record<VestColor, string> = {
  yellow: "text-vest-yellow",
  red: "text-vest-red",
  black: "text-vest-black",
  blue: "text-vest-blue",
  white: "text-vest-white",
}

/** The tokens above, to measure the contrast. */
const HEXES: Record<VestColor, string> = {
  yellow: "#F2C200",
  red: "#D93636",
  black: "#1C1426",
  blue: "#2F6FD6",
  white: "#FFFFFF",
}

const NAMES: Record<VestColor, string> = {
  yellow: "Amarelo",
  red: "Vermelho",
  black: "Preto",
  blue: "Azul",
  white: "Branco",
}

const SIZES = {
  sm: "size-4",
  md: "size-[18px]",
  lg: "size-5",
  scoreboard: "size-[52px]",
} as const

/** Uma das cores do tema ou qualquer outra, em `#RRGGBB`. */
type VestFill = { color: VestColor; hex?: undefined } | { hex: string; color?: undefined }

type VestProps = Omit<React.ComponentProps<"svg">, "children" | "color"> & VestFill & {
  size?: keyof typeof SIZES
  /**
   * Fio de contorno para o colete não sumir no fundo. Por padrão ele só aparece no tema em que a
   * cor some, como o branco no claro e o preto no escuro.
   */
  outline?: boolean
  /** Sobre o roxo do herói, onde o fio aparece só nas cores que somem nele. */
  onHero?: boolean
  /** Nome acessível. Sem ele o colete é decorativo: ele sempre vem ao lado do nome do time. */
  label?: string
}

const LIGHT_SURFACE = "#FFFFFF"
const DARK_SURFACE = "#1F1829"
/** The white 12% circle of the vest, at the light end of the gradient of the hero. */
const HERO_SURFACE = "#6F44AA"
/** Lower than the one below, because the palette's red and blue already stand out from the purple by their hue. */
const MIN_HERO_CONTRAST = 1.3
/** Below this the shape of the vest is lost on the surface; the yellow of the palette is just above it. */
const MIN_CONTRAST = 1.5

const OUTLINES = {
  both: "text-muted-foreground/70",
  light: "text-muted-foreground/70 dark:hidden",
  dark: "hidden text-white/60 dark:block",
  hero: "text-white/60",
} as const

function Vest({ color, hex, size = "md", outline, onHero = false, label, className, ...props }: VestProps) {
  const outlineTheme = outline === undefined ? vanishingTheme(color, hex, onHero) : outline ? "both" : null
  return (
    <svg
      viewBox="0 0 24 24"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      data-slot="vest"
      data-color={color ?? hex}
      className={cn("shrink-0", SIZES[size], className)}
      {...props}
    >
      <path d={iconPath("vest")} fill={hex ?? "currentColor"} className={color && COLORS[color]} />
      {outlineTheme ? (
        <path d={iconPath("vest-outline")} fill="currentColor" data-theme={outlineTheme} className={OUTLINES[outlineTheme]} />
      ) : null}
    </svg>
  )
}

function vanishingTheme(color: VestColor | undefined, hex: string | undefined, onHero: boolean): keyof typeof OUTLINES | null {
  if (onHero) {
    const fill = hex ?? (color ? HEXES[color] : LIGHT_SURFACE)
    const isDarker = luminance(fill) < luminance(HERO_SURFACE)
    return isDarker || contrast(fill, HERO_SURFACE) < MIN_HERO_CONTRAST ? "hero" : null
  }
  if (hex === undefined) return color === "white" ? "both" : color === "black" ? "dark" : null
  if (contrast(hex, LIGHT_SURFACE) < MIN_CONTRAST) return "light"
  return contrast(hex, DARK_SURFACE) < MIN_CONTRAST ? "dark" : null
}

/** https://www.w3.org/TR/WCAG22/#dfn-contrast-ratio */
function contrast(one: string, other: string): number {
  const [darker, lighter] = [luminance(one), luminance(other)].sort((a, b) => a - b)
  return (lighter + 0.05) / (darker + 0.05)
}

function luminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

export { Vest, NAMES as VEST_NAMES }
export type { VestProps, VestColor, VestFill }
