import type { GroupSummary } from "@meujogo/shared"
import { useParams } from "next/navigation"
import { useAccess } from "../access/access-query"
import type { SettledAccess } from "../access/resolve-redirect"

type SignedIn = Extract<SettledAccess, { status: "signed_in" }>

/** The group in the address. `group` is missing when it is not in the list of the person. */
export function useCurrentGroup(): { slug: string; group?: GroupSummary; signedIn?: SignedIn } {
  const { slug } = useParams<{ slug: string }>()
  const { access } = useAccess()
  if (access.status !== "signed_in") return { slug }

  return { slug, group: access.groups.find((candidate) => candidate.slug === slug), signedIn: access }
}
