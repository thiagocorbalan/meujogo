import { initialsColorOn } from "@meujogo/engines"

/** For the crest of a group; without a color, it is the purple of the app. */
export function crestColors(accentColor: string | null): { color?: string; initialsColor?: string } {
  return accentColor ? { color: accentColor, initialsColor: initialsColorOn(accentColor) } : {}
}
