import type { ReactNode, Ref } from "react"
import { useSearchParams } from "next/navigation"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@meujogo/ui/components/ui/tabs"

export type MatchTab = "score" | "timeline" | "table"

const LABELS: Record<MatchTab, string> = { score: "Marcar", timeline: "Linha do tempo", table: "Tabela" }

/** The tab of the address, or the first one when it is not among the ones of the reader. */
export function useMatchTab(tabs: readonly [MatchTab, ...MatchTab[]]) {
  const params = useSearchParams()
  const asked = params.get("tab")
  const [first] = tabs
  const tab = tabs.find((one) => one === asked) ?? first

  function open(next: MatchTab): void {
    const search = new URLSearchParams(params)
    if (next === first) search.delete("tab")
    else search.set("tab", next)
    const query = search.toString()
    // Of the browser, because the router would read the page again from the server.
    window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname)
  }

  return { tab, open }
}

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
