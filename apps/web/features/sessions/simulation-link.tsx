import Link from "next/link"
import type { GroupSummary } from "@meujogo/shared"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { isAdminRole } from "../group-shell/roles"
import { simulationPath } from "./session-paths"

/** The way for an admin to practice a match that is not recorded. */
export function SimulationLink({ group: { slug, role } }: { group: Pick<GroupSummary, "slug" | "role"> }) {
  if (!isAdminRole(role)) return null
  return (
    <Link href={simulationPath(slug)} className={buttonVariants({ variant: "ghost" })}>
      Simular uma partida
    </Link>
  )
}
