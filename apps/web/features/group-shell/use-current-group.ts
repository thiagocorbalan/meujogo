import type { GroupSummary } from "@meujogo/shared"
import { useQuery } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useAccess } from "../access/access-query"
import type { SettledAccess } from "../access/resolve-redirect"
import { groupQuery } from "./group-queries"

type SignedIn = Extract<SettledAccess, { status: "signed_in" }>

type CurrentGroup = {
  slug: string
  /** Another one than `slug` when the group changed its address, as the last read of it says. */
  currentSlug: string
  /** Missing when the group is not in the list of the person. */
  group?: GroupSummary
  signedIn?: SignedIn
}

/**
 * The group in the address. At an old one, its `slug` stays the one of the address, which the API still
 * answers: a new one would make the screen start over, without what was typed on it.
 */
export function useCurrentGroup(): CurrentGroup {
  const { slug } = useParams<{ slug: string }>()
  const { access, updatedAt: listedAt } = useAccess()
  const { data: detail, dataUpdatedAt: detailedAt } = useQuery({ ...groupQuery(slug), enabled: false })
  if (access.status !== "signed_in") return { slug, currentSlug: detail?.slug ?? slug }

  const listed = access.groups.find(({ id, slug: listedSlug }) => (detail ? id === detail.id : listedSlug === slug))
  // Each is read on its own, so one of them can still be from before the change.
  const latest = listed && listedAt > detailedAt ? listed : detail
  const group = listed?.slug === slug ? listed : listed && { ...listed, slug }
  return { slug, currentSlug: latest?.slug ?? slug, group, signedIn: access }
}
