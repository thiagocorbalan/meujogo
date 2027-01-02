import Link from "next/link"
import type { GroupSummary } from "@meujogo/shared"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { useQuery } from "@tanstack/react-query"
import { isAdminRole } from "../group-shell/roles"
import { simulationPath } from "./session-paths"
import { currentSessionQuery } from "./session-queries"

/**
 * The way for an admin to practice a match that is not recorded. Away while the group has a game in progress, which is
 * the one to look at.
 */
export function SimulationLink({ group: { slug, role } }: { group: Pick<GroupSummary, "slug" | "role"> }) {
  const isAdmin = isAdminRole(role)
  const { data: current, isSuccess, isFetchedAfterMount } = useQuery({
    ...currentSessionQuery(slug),
    enabled: isAdmin,
    // What was kept can be from before the game started, and the link would show up only to go away.
    refetchOnMount: "always",
  })
  if (!isAdmin || !isSuccess || !isFetchedAfterMount || current.session?.status === "in_progress") return null
  return (
    <Link href={simulationPath(slug)} className={buttonVariants({ variant: "ghost" })}>
      Simular uma partida
    </Link>
  )
}
