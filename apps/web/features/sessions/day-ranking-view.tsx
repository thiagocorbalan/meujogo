import type { ReactNode, RefObject } from "react"
import type { GroupRole, Session, SessionResult } from "@meujogo/shared"
import { ChampionHero } from "@meujogo/ui/components/mj/champion-hero"
import { ImmersiveBlock, ImmersiveHeader, ImmersiveSheet } from "@meujogo/ui/components/mj/header"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@meujogo/ui/components/ui/tabs"
import { championPhotoAlt } from "@meujogo/ui/lib/champion-photo-alt"
import { cn } from "@meujogo/ui/lib/utils"
import { useQuery } from "@tanstack/react-query"
import { courtName } from "../courts/court-names"
import { isAdminRole } from "../group-shell/roles"
import { tabPath } from "../group-shell/tabs"
import { useGoBack } from "../group-shell/use-go-back"
import { useAddressTab } from "../navigation/use-address-tab"
import { championsText } from "./closing-texts"
import { dayRankingQuery } from "./day-ranking-queries"
import { DaySummary } from "./day-summary"
import { shortDay, weekday } from "./game-clock"
import { NightMatches } from "./night"
import { ShareResult } from "./share-result"
import { championsOf } from "./standings-rows"
import { useChampionPhoto } from "./use-champion-photo"

type DayRankingViewProps = {
  slug: string
  role: GroupRole
  accountId: string
  session: Session
  result: SessionResult
  /** What takes the focus of who closed the session. */
  championRef?: RefObject<HTMLElement | null>
  /** Whether the session was closed just now, which shows who won slowly. */
  isNew: boolean
}

const TABS = ["summary", "matches"] as const
type Tab = (typeof TABS)[number]
const LABELS: Record<Tab, string> = { summary: "Resumo", matches: "Partidas" }

/** How a session ended. */
export function DayRankingView({ slug, role, accountId, session, result, championRef, isNew }: DayRankingViewProps) {
  const { startsAt, venue, teams, matches } = session
  const goBack = useGoBack(tabPath(slug, "game"))
  const { tab, open } = useAddressTab<Tab>(TABS)
  const { data: ranking, dataUpdatedAt: readAt } = useQuery(dayRankingQuery(slug, session.id))
  const champions = championsOf(teams, result)
  const photo = useChampionPhoto({
    slug,
    session,
    accountId,
    url: ranking?.championPhotoUrl ?? null,
    readAt,
    alt: championPhotoAlt(champions, shortDay(startsAt)),
    canManage: ranking !== undefined && isAdminRole(role),
  })
  const panels: Record<Tab, ReactNode> = {
    summary: <DaySummary slug={slug} session={session} result={result} championPhoto={photo.shown} />,
    matches: <NightMatches slug={slug} role={role} {...session} plannedMatches={matches.length} />,
  }

  return (
    <>
      <ImmersiveBlock pattern="rhythm">
        <ImmersiveHeader
          title={`Sessão de ${weekday(startsAt)}`}
          subtitle={`${shortDay(startsAt)} · ${courtName(venue)}`}
          onBack={goBack}
          action={
            ranking ? (
              <div className="flex shrink-0 gap-2">
                <ShareResult slug={slug} session={session} result={result} ranking={ranking} />
                {photo.menu}
              </div>
            ) : undefined
          }
        />
        <ChampionHero
          ref={championRef}
          tabIndex={-1}
          aria-label={championsText(champions)}
          champions={champions.map(({ id, name, colorHex }) => ({ id, name, hex: colorHex }))}
          points={result.standings[0]?.points ?? 0}
          className={cn(isNew && "fade-in-0 slide-in-from-bottom-2 duration-(--mj-dur-slow) ease-out motion-safe:animate-in")}
        />
      </ImmersiveBlock>
      <ImmersiveSheet className="flex-1">
        <Tabs value={tab} onValueChange={(next) => open(next as Tab)} className="gap-6">
          <TabsList aria-label="Visão da sessão">
            {TABS.map((one) => (
              <TabsTrigger key={one} value={one}>
                {LABELS[one]}
              </TabsTrigger>
            ))}
          </TabsList>
          {TABS.map((one) => (
            <TabsContent key={one} value={one} className="flex flex-col gap-6">
              {panels[one]}
            </TabsContent>
          ))}
        </Tabs>
      </ImmersiveSheet>
      {photo.forms}
    </>
  )
}
