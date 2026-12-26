import type { GroupSummary } from "@meujogo/shared"
import { safeNextPath } from "./safe-next-path"

export type SettledAccess = { status: "signed_out" } | { status: "signed_in"; groups: GroupSummary[] }

export type Access = { status: "loading" } | { status: "error" } | SettledAccess

const SIGN_IN_ROUTES = ["/sign-in", "/sign-in/code"]

/** Where the person has to go from the current route, or null to stay. */
export function resolveRedirect({
  access,
  pathname,
  next,
}: {
  access: Access
  pathname: string
  next: string | null
}): string | null {
  if (access.status === "loading" || access.status === "error") return null

  const isSignInRoute = SIGN_IN_ROUTES.includes(pathname)
  if (access.status === "signed_out") {
    if (isSignInRoute) return null
    return pathname === "/" ? "/sign-in" : `/sign-in?next=${encodeURIComponent(pathname)}`
  }

  const [firstGroup] = access.groups
  const home = firstGroup ? `/g/${firstGroup.slug}` : "/welcome"
  if (isSignInRoute || pathname === "/") return safeNextPath(next) ?? home
  if (firstGroup && pathname === "/welcome") return home
  if (!firstGroup && pathname.startsWith("/g/")) return home
  return null
}
