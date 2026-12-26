"use client"

import { useState } from "react"
import type { GroupRole } from "@meujogo/shared"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { Icon } from "@meujogo/ui/components/icon"
import { Hero, HeroAction, HeroNumber } from "@meujogo/ui/components/mj/hero"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { Alert, AlertDescription, AlertTitle } from "@meujogo/ui/components/ui/alert"
import { Button } from "@meujogo/ui/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { iconPath } from "@meujogo/ui/icons"
import { LoadingSpinner } from "../access/loading-spinner"
import { playersQuery } from "../players/player-queries"
import { groupMenu } from "./group-menu"
import { groupQuery } from "./group-queries"
import { isAdminRole } from "./roles"
import { useCurrentGroup } from "./use-current-group"

/** The Grupo tab. */
export function GroupHome() {
  const { slug, group } = useCurrentGroup()

  return group ? <GroupOverview slug={slug} role={group.role} /> : null
}

function GroupOverview({ slug, role }: { slug: string; role: GroupRole }) {
  const [isInviting, setIsInviting] = useState(false)
  const season = useQuery(groupQuery(slug))
  const players = useQuery(playersQuery(slug, isAdminRole(role)))
  const activePlayers = players.data?.players.filter(({ status }) => status === "active")
  const failed = [season, players].filter(hasNothingToShow)
  const isPlayersMissing = hasNothingToShow(players)
  const { shortcuts, canInvite } = groupMenu(slug, role)
  const invite = () => setIsInviting(true)

  return (
    <div className="flex flex-col gap-6">
      {failed.length > 0 ? (
        <LoadError
          title={loadErrorTitle({ season: hasNothingToShow(season), players: isPlayersMissing })}
          // Next to the hero, the only primary action is the invite.
          isPrimary={isPlayersMissing}
          isRetrying={failed.some((query) => query.isFetching)}
          onRetry={() => failed.forEach((query) => void query.refetch())}
        />
      ) : null}
      {isPlayersMissing ? (
        canInvite ? (
          <Button variant="secondary" onClick={invite}>
            Convidar para o grupo
          </Button>
        ) : null
      ) : (
        <Hero action={canInvite ? <HeroAction onClick={invite}>Convidar para o grupo</HeroAction> : null}>
          {activePlayers ? (
            <PlayersCount
              total={activePlayers.length}
              withAccount={activePlayers.filter((player) => player.hasAccount).length}
            />
          ) : (
            <div role="status" aria-label="Carregando os jogadores">
              <Skeleton className="h-12 w-40 bg-white/20" />
              <Skeleton className="mt-1 h-5 w-28 bg-white/20" />
            </div>
          )}
        </Hero>
      )}

      <ListGroup>
        {shortcuts.map(({ id, title, icon, path }) => (
          <ListRow
            key={id}
            start={<Icon path={iconPath(icon)} className="size-5 text-ink" />}
            title={title}
            end={id === "players" ? <PlayersTotal total={activePlayers?.length} isPending={players.isPending && !isPlayersMissing} /> : null}
            chevron
            href={path}
            linkComponent={Link}
          />
        ))}
      </ListGroup>

      <InviteSheet open={isInviting} onOpenChange={setIsInviting} />
    </div>
  )
}

function PlayersCount({ total, withAccount }: { total: number; withAccount: number }) {
  return (
    <div>
      <HeroNumber value={total} label={total === 1 ? "jogador" : "jogadores"} />
      <p className="mt-1 text-sm text-white/80">
        <span className="font-num font-semibold">{withAccount}</span> com conta
      </p>
    </div>
  )
}

function PlayersTotal({ total, isPending }: { total: number | undefined; isPending: boolean }) {
  if (isPending) return <Skeleton className="h-5 w-6" />
  return <span className="font-num text-base font-semibold text-muted-foreground">{total}</span>
}

/** A new try puts the query back to pending; the error stays on screen until that try is over. */
function hasNothingToShow({ data, errorUpdateCount }: { data: unknown; errorUpdateCount: number }): boolean {
  return data === undefined && errorUpdateCount > 0
}

function loadErrorTitle({ season, players }: { season: boolean; players: boolean }): string {
  if (season && players) return "Não deu para carregar a temporada e os jogadores."
  return season ? "Não deu para carregar a temporada." : "Não deu para carregar os jogadores."
}

type LoadErrorProps = {
  title: string
  isPrimary: boolean
  isRetrying: boolean
  onRetry: () => void
}

function LoadError({ title, isPrimary, isRetrying, onRetry }: LoadErrorProps) {
  return (
    <div className="flex flex-col gap-3">
      <Alert>
        <Icon path={iconPath("error")} className="text-error-ink!" />
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>Tenta de novo em instantes.</AlertDescription>
      </Alert>
      {/* Focusable while it runs, so whoever uses the keyboard does not lose the place. */}
      <Button
        variant={isPrimary ? "default" : "secondary"}
        disabled={isRetrying}
        focusableWhenDisabled
        className="aria-disabled:opacity-45"
        onClick={onRetry}
      >
        {isRetrying ? <LoadingSpinner /> : null}
        Tentar de novo
      </Button>
    </div>
  )
}

function InviteSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto w-full max-w-2xl pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <SheetHeader>
          <SheetTitle>Convidar para o grupo</SheetTitle>
          <SheetDescription>O link de convite chega em breve.</SheetDescription>
        </SheetHeader>
      </SheetContent>
    </Sheet>
  )
}
