"use client"

import { useState } from "react"
import type { GroupRole } from "@meujogo/shared"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { Icon } from "@meujogo/ui/components/icon"
import { Hero, HeroAction, HeroNumber } from "@meujogo/ui/components/mj/hero"
import { ListGroup, ListRow, StatusChip } from "@meujogo/ui/components/mj/list"
import { Alert, AlertDescription, AlertTitle } from "@meujogo/ui/components/ui/alert"
import { Button } from "@meujogo/ui/components/ui/button"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { iconPath } from "@meujogo/ui/icons"
import { LoadingSpinner } from "../access/loading-spinner"
import { joinRequestsQuery } from "../members/join-request-queries"
import { playersQuery } from "../players/player-queries"
import { rulesQuery } from "../rules/rules-queries"
import { rulesPath } from "../rules/rules-paths"
import { groupMenu } from "./group-menu"
import { groupQuery } from "./group-queries"
import { InviteSheet } from "./invite-sheet"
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
  // A failure here stays quiet: the notice is not worth an error over the rest of the tab.
  const hasNewRules = useQuery(rulesQuery(slug)).data?.hasUnseenVersion === true
  const activePlayers = players.data?.players.filter(({ status }) => status === "active")
  // It stays quiet too: the Membros screen says when the requests cannot be read.
  const pendingCount = useQuery({ ...joinRequestsQuery(slug), enabled: isAdminRole(role) }).data?.length ?? 0
  const failed = [season, players].filter(hasNothingToShow)
  const isPlayersMissing = hasNothingToShow(players)
  const { shortcuts, canInvite } = groupMenu(slug, role)
  const invite = () => setIsInviting(true)

  return (
    <div className="flex flex-col gap-6">
      {hasNewRules ? (
        <Alert role="status">
          <Icon path={iconPath("info")} />
          <AlertTitle>As regras do grupo mudaram. Dá uma lida.</AlertTitle>
          <AlertDescription>
            <Link href={rulesPath(slug)} className="inline-flex min-h-11 items-center rounded-sm font-semibold text-ink outline-none focus-visible:ring-3 focus-visible:ring-ring">
              Ver regras
            </Link>
          </AlertDescription>
        </Alert>
      ) : null}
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
              pending={canInvite ? pendingCount : 0}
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
            end={
              id === "players" ? (
                <PlayersTotal total={activePlayers?.length} isPending={players.isPending && !isPlayersMissing} />
              ) : id === "rules" && hasNewRules ? (
                <StatusChip>Atualizadas</StatusChip>
              ) : id === "members" && canInvite && pendingCount > 0 ? (
                <StatusChip>
                  <PendingCount count={pendingCount} />
                </StatusChip>
              ) : null
            }
            chevron
            href={path}
            linkComponent={Link}
          />
        ))}
      </ListGroup>

      {canInvite ? <InviteSheet slug={slug} open={isInviting} onOpenChange={setIsInviting} /> : null}
    </div>
  )
}

function PlayersCount({ total, withAccount, pending }: { total: number; withAccount: number; pending: number }) {
  return (
    <div>
      <HeroNumber value={total} label={total === 1 ? "jogador" : "jogadores"} />
      <p className="mt-1 text-sm text-white/80">
        <span className="font-num font-semibold">{withAccount}</span> com conta
        {pending > 0 ? (
          <>
            {" "}
            · <PendingCount count={pending} />
          </>
        ) : null}
      </p>
    </div>
  )
}

function PendingCount({ count }: { count: number }) {
  return (
    <span>
      <span className="font-num font-semibold">{count}</span> {count === 1 ? "pendente" : "pendentes"}
    </span>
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
