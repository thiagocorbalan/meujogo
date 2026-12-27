import { invitePath, inviteTokenOf } from "../invite/invite-paths"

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

/** Where the query of a sign-in route asks to go: the invite comes before any other place. */
export function signInDestination({ invite, next }: { invite?: unknown; next?: unknown }): string | null {
  const isInvite = typeof invite === "string" && invite !== ""
  return (isInvite ? safeNextPath(invitePath(invite)) : null) ?? safeNextPath(next)
}

/** Carries the destination along the sign-in routes. */
export function withNext(route: string, next: string | null): string {
  if (!next) return route
  const token = inviteTokenOf(next)
  return token ? `${route}?invite=${token}` : `${route}?next=${encodeURIComponent(next)}`
}

function hasControlCharacter(value: string): boolean {
  return [...value].some((character) => character < " " || character === "\u007f")
}
