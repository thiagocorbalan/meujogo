"use client"

import { useState, type ReactNode } from "react"
import type { GroupRole } from "@meujogo/shared"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { Icon } from "@meujogo/ui/components/icon"
import { Hero, HeroAction, HeroNumber } from "@meujogo/ui/components/mj/hero"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { Alert, AlertDescription, AlertTitle } from "@meujogo/ui/components/ui/alert"
import { Button } from "@meujogo/ui/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { iconPath } from "@meujogo/ui/icons"
import { useAccess } from "../access/access-query"
import { LoadingSpinner } from "../access/loading-spinner"
import { groupMenu } from "./group-menu"
import { activePlayersQuery } from "./group-queries"

/** The Grupo tab. */
export function GroupHome() {
  const { slug } = useParams<{ slug: string }>()
  const { access } = useAccess()
  const group = access.status === "signed_in" ? access.groups.find((candidate) => candidate.slug === slug) : undefined

  return group ? <GroupOverview slug={slug} role={group.role} /> : null
}

function GroupOverview({ slug, role }: { slug: string; role: GroupRole }) {
  const [isInviting, setIsInviting] = useState(false)
  const players = useQuery(activePlayersQuery(slug))
  // A new try puts the query back to pending; the error stays on screen until it is over.
  const hasFailed = !players.data && players.errorUpdateCount > 0
  const { shortcuts, canInvite } = groupMenu(slug, role)
  const invite = () => setIsInviting(true)

  return (
    <div className="flex flex-col gap-6">
      {hasFailed ? (
        <PlayersError isRetrying={players.isFetching} onRetry={() => void players.refetch()}>
          {canInvite ? (
            <Button variant="secondary" onClick={invite}>
              Convidar para o grupo
            </Button>
          ) : null}
        </PlayersError>
      ) : (
        <Hero action={canInvite ? <HeroAction onClick={invite}>Convidar para o grupo</HeroAction> : null}>
          {players.data ? (
            <PlayersCount
              total={players.data.length}
              withAccount={players.data.filter((player) => player.hasAccount).length}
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
            end={id === "players" ? <PlayersTotal total={players.data?.length} isPending={players.isPending && !hasFailed} /> : null}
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

type PlayersErrorProps = {
  isRetrying: boolean
  onRetry: () => void
  /** The invite, which has no hero to live in while the number is missing. */
  children: ReactNode
}

function PlayersError({ isRetrying, onRetry, children }: PlayersErrorProps) {
  return (
    <div className="flex flex-col gap-3">
      <Alert>
        <Icon path={iconPath("error")} className="text-error-ink!" />
        <AlertTitle>Não deu para carregar os jogadores.</AlertTitle>
        <AlertDescription>Tenta de novo em instantes.</AlertDescription>
      </Alert>
      {/* Focusable while it runs, so whoever uses the keyboard does not lose the place. */}
      <Button disabled={isRetrying} focusableWhenDisabled className="aria-disabled:opacity-45" onClick={onRetry}>
        {isRetrying ? <LoadingSpinner /> : null}
        Tentar de novo
      </Button>
      {children}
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
