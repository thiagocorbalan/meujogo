import type { ReactNode, Ref } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@meujogo/ui/components/ui/tabs"

export type MatchTab = "score" | "timeline" | "table"

const LABELS: Record<MatchTab, string> = { score: "Marcar", timeline: "Linha do tempo", table: "Tabela" }

type MatchTabsProps = {
  tab: MatchTab
  onOpen: (tab: MatchTab) => void
  /** Of each tab that the reader has, in order. */
  panels: Partial<Record<MatchTab, ReactNode>>
  /** Of the tab itself, and not of what it shows. */
  timelineRef?: Ref<HTMLButtonElement>
}

export function MatchTabs({ tab, onOpen, panels, timelineRef }: MatchTabsProps) {
  const tabs = Object.keys(panels) as MatchTab[]
  return (
    <Tabs value={tab} onValueChange={(next) => onOpen(next as MatchTab)} className="gap-4">
      <TabsList aria-label="Visão da partida" className="max-w-full flex-wrap">
        {tabs.map((one) => (
          <TabsTrigger key={one} value={one} ref={one === "timeline" ? timelineRef : undefined}>
            {LABELS[one]}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((one) => (
        <TabsContent key={one} value={one}>
          {panels[one]}
        </TabsContent>
      ))}
    </Tabs>
  )
}
