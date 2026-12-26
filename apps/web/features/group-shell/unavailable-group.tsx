"use client"

import { useState } from "react"
import type { GroupSummary } from "@meujogo/shared"
import { DetailHeader } from "@meujogo/ui/components/mj/header"
import { Button } from "@meujogo/ui/components/ui/button"
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@meujogo/ui/components/ui/empty"
import { GroupSwitcherSheet } from "./group-switcher-sheet"
import type { TabId } from "./tabs"

/** Suspended, closed, unknown and somebody else's groups all look the same, so the screen reveals nothing. */
export function UnavailableGroup({ groups, tab }: { groups: GroupSummary[]; tab: TabId }) {
  const [isSwitching, setIsSwitching] = useState(false)
  const openSwitcher = () => setIsSwitching(true)

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-2xl flex-col">
      <DetailHeader title="Grupo" onBack={openSwitcher} />
      <main className="flex flex-1 flex-col p-4">
        <Empty className="bg-transparent">
          <EmptyHeader>
            <EmptyTitle>
              <h2>Este grupo está indisponível.</h2>
            </EmptyTitle>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={openSwitcher}>Ver meus grupos</Button>
          </EmptyContent>
        </Empty>
      </main>
      <GroupSwitcherSheet groups={groups} tab={tab} open={isSwitching} onOpenChange={setIsSwitching} />
    </div>
  )
}
