"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import type { GroupSummary, Session } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { FilterPills } from "@meujogo/ui/components/mj/filter-pills"
import { Alert, AlertDescription } from "@meujogo/ui/components/ui/alert"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { useQuery } from "@tanstack/react-query"
import { codeOf, errorText } from "../../lib/api-client"
import { SaveFailure } from "../courts/save-failure"
import { LeaveDialog } from "../forms/leave-dialog"
import { SaveButton } from "../forms/save-button"
import { DetailScreen } from "../group-shell/detail-screen"
import { EmptyScreen } from "../group-shell/empty-screen"
import { LoadError } from "../group-shell/load-error"
import { isPreviousScreen } from "../group-shell/screen-history"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { focusTitle } from "../navigation/focus-title"
import { useLeaveGuard } from "../navigation/use-leave-guard"
import { DRAW_MODES } from "../settings/settings-labels"
import type { DrawBoard } from "./draw-board"
import { DrawTeams } from "./draw-teams"
import { SessionLoading } from "./session-loading"
import { SessionNotFound } from "./session-not-found"
import { sessionPath } from "./session-paths"
import { sessionQuery, useIsSavingSession } from "./session-queries"
import { isOperatorRole } from "./session-roles"
import { isUpcoming } from "./session-status"
import { REPEATED_TEXT, useDraw } from "./use-draw"

const TITLE = "Sorteio"
const MODES = DRAW_MODES.map(({ value, label }) => ({ value, label }))

export function DrawScreen() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const { group, signedIn } = useCurrentGroup()
  if (!group || !signedIn) return null

  const { email } = signedIn.account
  if (!isOperatorRole(group.role)) return <Refused gamePath={sessionPath(group.slug, sessionId)} />
  // What is on the screen belongs to who drew it, in the role they had: the attributes are not for every role.
  return <GameDraw key={`${email} ${group.role} ${sessionId}`} group={group} id={sessionId} email={email} />
}

type GameDrawProps = { group: GroupSummary; id: string; email: string }

/** A save from before this screen opened decides which teams it opens with, so it ends first. */
function GameDraw(props: GameDrawProps) {
  const { group, id } = props
  const isSaving = useIsSavingSession(group.slug)
  const [canOpen, setCanOpen] = useState(!isSaving)
  if (!canOpen && !isSaving) setCanOpen(true)

  if (canOpen) return <OpenDraw {...props} />
  return (
    <DetailScreen title={TITLE} parentPath={sessionPath(group.slug, id)}>
      <SessionLoading />
    </DetailScreen>
  )
}

function OpenDraw({ group: { slug }, id, email }: GameDrawProps) {
  const {
    data: session,
    error,
    isFetchedAfterMount,
    refetch,
  } = useQuery({
    ...sessionQuery(slug, id),
    // The teams in the cache can be older than what somebody else just saved.
    staleTime: 0,
  })

  if (session && isFetchedAfterMount) return <Drawing slug={slug} session={session} email={email} />
  return (
    <DetailScreen title={TITLE} parentPath={sessionPath(slug, id)}>
      {session === null ? (
        <SessionNotFound slug={slug} />
      ) : error ? (
        <LoadError onRetry={() => void refetch()} />
      ) : (
        <SessionLoading />
      )}
    </DetailScreen>
  )
}

function Drawing({ slug, session, email }: { slug: string; session: Session; email: string }) {
  const router = useRouter()
  const gamePath = sessionPath(slug, session.id)
  const isOver = !isUpcoming(session.status)
  const drawing = useDraw({ slug, session, email, onSaved: leaveSaved })
  const { board, failure, hasFailedToOpen } = drawing
  const isBusy = drawing.isAsking || drawing.isSaving
  const guard = useLeaveGuard(drawing.isUnsaved && !isOver)
  useTitleFocusWhenOver(isOver)

  function leaveSaved() {
    guard.release()
    toast.success("Times salvos. Agora é na quadra.")
    if (isPreviousScreen(gamePath)) router.back()
    else router.replace(gamePath)
  }

  function retry() {
    drawing.retry()
    // The button leaves the screen with the reason of the failure.
    focusTitle()
  }

  let content: ReactNode
  if (isOver) {
    content = <Closed title={overText(session)} gamePath={gamePath} />
  } else if (board && !hasFailedToOpen) {
    content = (
      <div className="flex flex-col gap-6">
        <FilterPills
          label="Modo do sorteio"
          options={MODES}
          value={drawing.mode}
          onChange={drawing.draw}
          disabled={isBusy}
        />
        {board.repeated ? <RepeatedNotice /> : null}
        <DrawTeams
          key={drawing.drawCount}
          board={board}
          session={session}
          isBusy={isBusy}
          onMove={drawing.move}
        />
      </div>
    )
  } else if (!failure) {
    content = <TeamsLoading />
  } else if (codeOf(failure) === "not_enough_players") {
    content = <Closed title={errorText(failure)} gamePath={gamePath} />
  } else {
    content = <LoadError reason={errorText(failure)} onRetry={retry} />
  }

  return (
    <DetailScreen
      title={TITLE}
      subtitle={board && !isOver ? subtitleOf(board) : undefined}
      parentPath={gamePath}
      onLeave={guard.onLeave}
      footer={board && !isOver ? <DrawActions drawing={drawing} /> : undefined}
    >
      {/* Always here, because a live region that arrives with its text is not read out. */}
      <p role="status" aria-label="Andamento do sorteio" className="sr-only">
        {drawing.news}
      </p>
      {content}
      <LeaveDialog open={guard.isAsking} onStay={guard.stay} onLeave={guard.leave} />
    </DetailScreen>
  )
}

/** The button that found out that the game started leaves the screen, and would take the focus with it. */
function useTitleFocusWhenOver(isOver: boolean): void {
  const wasOver = useRef(isOver)

  useEffect(() => {
    if (isOver && !wasOver.current && document.activeElement === document.body) focusTitle()
    wasOver.current = isOver
  }, [isOver])
}

function DrawActions({ drawing }: { drawing: ReturnType<typeof useDraw> }) {
  const { mode, failure, hasFailedToOpen, isAsking, isDrawing, isSaving, canSave, draw, save } = drawing
  return (
    <ActionBar>
      {failure && !hasFailedToOpen ? <SaveFailure error={failure} /> : null}
      {/* An answer can lock the button that has the keyboard focus, which it then keeps. */}
      <div className="flex flex-wrap gap-2 *:flex-1 *:aria-disabled:opacity-45">
        <SaveButton
          variant="secondary"
          isSaving={isDrawing}
          disabled={isAsking || isSaving}
          focusableWhenDisabled
          onClick={() => draw(mode)}
        >
          {isDrawing ? null : <Icon path={iconPath("draw")} />}
          Ressortear
        </SaveButton>
        <SaveButton isSaving={isSaving} disabled={isAsking || !canSave} focusableWhenDisabled onClick={save}>
          Salvar times
        </SaveButton>
      </div>
    </ActionBar>
  )
}

function RepeatedNotice() {
  return (
    <Alert role="note">
      <Icon path={iconPath("info")} />
      <AlertDescription>{REPEATED_TEXT}</AlertDescription>
    </Alert>
  )
}

function Refused({ gamePath }: { gamePath: string }) {
  return (
    <DetailScreen title={TITLE} parentPath={gamePath}>
      <Closed title="Só quem é admin ou moderador sorteia os times." gamePath={gamePath} />
    </DetailScreen>
  )
}

/** Nothing to draw here. */
function Closed({ title, gamePath }: { title: string; gamePath: string }) {
  return (
    <EmptyScreen
      title={title}
      action={
        <Link href={gamePath} replace className={buttonVariants()}>
          Abrir o jogo
        </Link>
      }
    />
  )
}

function TeamsLoading() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <Skeleton className="h-10 w-56 rounded-full" />
      {Array.from({ length: 2 }, (_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-52" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      ))}
    </div>
  )
}

function overText({ status }: Session): string {
  return status === "canceled" ? "Este jogo foi cancelado." : "A 1ª partida já começou. Os times estão definidos."
}

function subtitleOf({ teams }: DrawBoard): string {
  const playerCount = teams.reduce((count, { players }) => count + players.length, 0)
  return `${String(playerCount)} de linha · ${String(teams.length)} times`
}
