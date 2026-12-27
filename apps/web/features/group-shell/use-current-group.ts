import type { GroupSummary } from "@meujogo/shared"
import { useQuery } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useAccess } from "../access/access-query"
import type { SettledAccess } from "../access/resolve-redirect"
import { groupQuery } from "./group-queries"

type SignedIn = Extract<SettledAccess, { status: "signed_in" }>

type CurrentGroup = {
  slug: string
  /** Another one than `slug` when the group changed its address. */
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
  const { access } = useAccess()
  const { data: detail } = useQuery({ ...groupQuery(slug), enabled: false })
  const currentSlug = detail?.slug ?? slug
  if (access.status !== "signed_in") return { slug, currentSlug }

  const listed = access.groups.find((candidate) => candidate.slug === slug)
  const moved = currentSlug === slug ? undefined : access.groups.find((candidate) => candidate.id === detail?.id)
  return { slug, currentSlug, group: listed ?? (moved && { ...moved, slug }), signedIn: access }
}
