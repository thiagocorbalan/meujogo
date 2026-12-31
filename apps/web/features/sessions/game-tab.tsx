"use client"

import { useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import type { GroupSummary } from "@meujogo/shared"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { useQuery } from "@tanstack/react-query"
import { SettledArea } from "../../lib/settled-area"
import { EmptyScreen } from "../group-shell/empty-screen"
import { LoadError } from "../group-shell/load-error"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { SessionLoading } from "./session-loading"
import { newSessionPath, sessionPath } from "./session-paths"
import { currentSessionQuery } from "./session-queries"
import { isOperatorRole } from "./session-roles"
import { SimulationLink } from "./simulation-link"

/** The Jogo tab: leads to the game or, without one, to scheduling it. */
export function GameTab() {
  const { group } = useCurrentGroup()

  return group ? <CurrentGame group={group} /> : null
}

function CurrentGame({ group }: { group: GroupSummary }) {
  const { slug, role } = group
  const router = useRouter()
  const { data: current, error, refetch } = useQuery(currentSessionQuery(slug))
  const openId = current?.session?.id

  useEffect(() => {
    if (openId) router.replace(sessionPath(slug, openId))
  }, [openId, slug, router])

  if (!current && error) return <LoadError onRetry={() => void refetch()} />
  if (!current || openId) return <SessionLoading />
  if (!isOperatorRole(role)) {
    return (
      <EmptyScreen title="Nenhum jogo marcado" description="Quando o organizador marcar o jogo, ele aparece aqui." />
    )
  }
  return (
    <SettledArea className="contents">
      <EmptyScreen
        title="Nenhum jogo marcado"
        description="Marque o próximo jogo para a turma confirmar presença."
        action={
          <>
            <Link href={newSessionPath(slug)} className={buttonVariants()}>
              Marcar o jogo
            </Link>
            <SimulationLink group={group} />
          </>
        }
      />
    </SettledArea>
  )
}
