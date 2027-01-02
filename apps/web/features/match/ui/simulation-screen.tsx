"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import type { GroupSummary } from "@meujogo/shared"
import { Button } from "@meujogo/ui/components/ui/button"
import { QueryClientProvider, useQuery } from "@tanstack/react-query"
import { useSettled } from "../../../lib/use-settled"
import { tabPath } from "../../group-shell/tabs"
import { useCurrentGroup } from "../../group-shell/use-current-group"
import { useGoBack } from "../../group-shell/use-go-back"
import { focusTitle } from "../../navigation/focus-title"
import { SIMULATION_ASSISTS_ENABLED } from "../adapters/simulation-match-gateway"
import { buildMatchView } from "../application/build-match-view"
import { LiveMatch } from "./live-match"
import { openSimulation, type Simulation } from "./open-simulation"

export function SimulationScreen() {
  const { group, signedIn } = useCurrentGroup()
  if (!group || !signedIn) return null

  return <Simulations key={`${signedIn.account.id} ${group.id}`} group={group} />
}

/** One match at a time, each from scratch. */
function Simulations({ group }: { group: GroupSummary }) {
  const [round, setRound] = useState(1)

  useEffect(() => {
    // The button that started this one is gone.
    if (round === 1) return
    window.scrollTo(0, 0)
    focusTitle()
  }, [round])

  return <SimulatedMatch key={round} group={group} onRestart={() => setRound(round + 1)} />
}

type SimulatedMatchProps = { group: GroupSummary; onRestart: () => void }

function SimulatedMatch(props: SimulatedMatchProps) {
  const [simulation] = useState(openSimulation)
  useEffect(() => simulation.close, [simulation])

  return (
    <QueryClientProvider client={simulation.queryClient}>
      <Playing simulation={simulation} {...props} />
    </QueryClientProvider>
  )
}

type PlayingProps = SimulatedMatchProps & { simulation: Simulation }

function Playing({ simulation: { query, commands }, group, onRestart }: PlayingProps) {
  const { data: confirmed } = useQuery(query)
  const pending = useSyncExternalStore(commands.subscribe, commands.getPending, commands.getPending)
  const gamePath = tabPath(group.slug, "game")
  const { capabilities, submit } = commands

  return (
    <LiveMatch
      group={group}
      view={{
        match: buildMatchView({ match: confirmed, assistsEnabled: SIMULATION_ASSISTS_ENABLED }, pending),
        confirmed,
        isRead: true,
        isFromApi: false,
        assistsEnabled: SIMULATION_ASSISTS_ENABLED,
        sessionStatus: "in_progress",
        capabilities,
        submit,
      }}
      parentPath={gamePath}
      outcome={<SimulationOutcome gamePath={gamePath} onRestart={onRestart} />}
    />
  )
}

function SimulationOutcome({ gamePath, onRestart }: { gamePath: string; onRestart: () => void }) {
  const goBack = useGoBack(gamePath)
  const settled = useSettled()

  return (
    <div className="flex flex-col gap-2">
      <Button onClick={settled(onRestart)}>Simular de novo</Button>
      <Button variant="secondary" onClick={settled(goBack)}>
        Sair
      </Button>
    </div>
  )
}
