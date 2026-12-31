"use client"

import { useLayoutEffect, type ReactNode } from "react"
import Link from "next/link"
import { SimulationBanner } from "@meujogo/ui/components/mj/simulation-banner"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { withdrawActions } from "@meujogo/ui/components/ui/sonner"
import { DetailScreen } from "../../group-shell/detail-screen"
import { EmptyScreen } from "../../group-shell/empty-screen"
import { isAdminRole } from "../../group-shell/roles"
import { tabPath } from "../../group-shell/tabs"
import { useCurrentGroup } from "../../group-shell/use-current-group"

/** Around every screen of the simulation, so that none can be opened by others or without the banner. */
export function SimulationFrame({ children }: { children: ReactNode }) {
  const { group } = useCurrentGroup()
  if (!group) return null
  if (!isAdminRole(group.role)) return <Refused gamePath={tabPath(group.slug, "game")} />

  return <Simulating>{children}</Simulating>
}

function Simulating({ children }: { children: ReactNode }) {
  // The way back of a real event outlives its screen, and here it would seem to be of the simulation.
  useLayoutEffect(withdrawActions, [])

  return (
    // The match takes the height that the banner leaves.
    <div className="flex min-h-svh flex-col [&>main]:min-h-0 [&>main]:flex-1">
      <SimulationBanner />
      {children}
    </div>
  )
}

function Refused({ gamePath }: { gamePath: string }) {
  return (
    <DetailScreen title="Simulação" parentPath={gamePath}>
      <EmptyScreen
        title="Só quem é admin simula partidas."
        action={
          <Link href={gamePath} replace className={buttonVariants()}>
            Ir para a aba Jogo
          </Link>
        }
      />
    </DetailScreen>
  )
}
