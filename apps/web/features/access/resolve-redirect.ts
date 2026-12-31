import type { GroupSummary } from "@meujogo/shared"
import { safeNextPath, withNext } from "./safe-next-path"

/** `name` is empty for who signs in by e-mail code. */
export type Account = { id: string; name: string; email: string; image: string | null }

export type SettledAccess =
  | { status: "signed_out" }
  | { status: "signed_in"; account: Account; groups: GroupSummary[] }

export type Access = { status: "loading" } | { status: "error" } | SettledAccess

const SIGN_IN_ROUTES = ["/sign-in", "/sign-in/code"]

/** Where the person has to go from the current route, or null to stay. */
export function resolveRedirect({
  access,
  pathname,
  search = "",
  next,
  lastGroup = null,
}: {
  access: Access
  pathname: string
  /** The query of the current route, with its `?`. */
  search?: string
  next: string | null
  /** Id of the last used group, because its slug can change; ignored when it is not in the list. */
  lastGroup?: string | null
}): string | null {
  if (access.status === "loading" || access.status === "error") return null

  const isSignInRoute = SIGN_IN_ROUTES.includes(pathname)
  if (access.status === "signed_out") {
    if (isSignInRoute) return null
    return withNext("/sign-in", pathname === "/" ? null : pathname + search)
  }

  const group = access.groups.find(({ id }) => id === lastGroup) ?? access.groups[0]
  const home = group ? `/g/${group.slug}` : "/welcome"
  if (isSignInRoute || pathname === "/") return safeNextPath(next) ?? home
  if (group && pathname === "/welcome") return home
  if (!group && pathname.startsWith("/g/")) return home
  return null
}
