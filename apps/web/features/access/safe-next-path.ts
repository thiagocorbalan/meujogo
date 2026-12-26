const APP_ORIGIN = "https://app.invalid"
const SIGN_IN_ROUTE = /^\/sign-in(\/|$)/

/** The in-app path to open after sign-in, or null when the value could lead outside the app. */
export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/")) return null
  if (value.includes("\\") || hasControlCharacter(value) || !URL.canParse(value, APP_ORIGIN)) return null

  const url = new URL(value, APP_ORIGIN)
  // Resolving dot segments can leave a leading `//`, which a browser reads as another host.
  if (url.origin !== APP_ORIGIN || url.pathname.startsWith("//")) return null
  if (SIGN_IN_ROUTE.test(url.pathname)) return null
  return url.pathname + url.search
}

/** Carries the destination along the sign-in routes. */
export function withNext(route: string, next: string | null): string {
  return next ? `${route}?next=${encodeURIComponent(next)}` : route
}

function hasControlCharacter(value: string): boolean {
  return [...value].some((character) => character < " " || character === "\u007f")
}
