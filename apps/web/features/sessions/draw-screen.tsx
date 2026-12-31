"use client"

import { useEffect, useId, type ReactNode } from "react"
import { useParams, useRouter } from "next/navigation"
import type { Session } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { FilterPills } from "@meujogo/ui/components/mj/filter-pills"
import { Alert, AlertDescription } from "@meujogo/ui/components/ui/alert"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { codeOf, errorText } from "../../lib/api-client"
import { SaveFailure } from "../courts/save-failure"
import { LeaveDialog } from "../forms/leave-dialog"
import { SaveButton } from "../forms/save-button"
import { DetailScreen } from "../group-shell/detail-screen"
import { LoadError } from "../group-shell/load-error"
import { isPreviousScreen } from "../group-shell/screen-history"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { focusTitle } from "../navigation/focus-title"
import { useLeaveGuard } from "../navigation/use-leave-guard"
import { DRAW_MODES } from "../settings/settings-labels"
import { ClosedGame, useTitleFocusWhenOver } from "./closed-game"
import type { DrawBoard } from "./draw-board"
import { DrawTeams } from "./draw-teams"
import { FreshGame } from "./fresh-game"
import { saveRefusalText } from "./save-refusal-text"
import { sessionPath } from "./session-paths"
import { isOperatorRole } from "./session-roles"
import { isUpcoming } from "./session-status"
import { REPEATED_TEXT, useDraw } from "./use-draw"

const TITLE = "Sorteio"
const MODES = DRAW_MODES.map(({ value, label }) => ({ value, label }))

export function DrawScreen() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const { group, signedIn } = useCurrentGroup()
  if (!group || !signedIn) return null

  const { id: accountId } = signedIn.account
  if (!isOperatorRole(group.role)) return <Refused gamePath={sessionPath(group.slug, sessionId)} />
  // What is on the screen belongs to who drew it, in the role they had: the attributes are not for every role.
  return (
    <FreshGame key={`${accountId} ${group.role} ${sessionId}`} title={TITLE} slug={group.slug} id={sessionId}>
      {(session) => <Drawing slug={group.slug} session={session} accountId={accountId} />}
    </FreshGame>
  )
}

function Drawing({ slug, session, accountId }: { slug: string; session: Session; accountId: string }) {
  const router = useRouter()
  const gamePath = sessionPath(slug, session.id)
  const isOver = !isUpcoming(session.status)
  const drawing = useDraw({ slug, session, accountId, onSaved: leaveSaved })
  const { board, failure, hasFailedToOpen } = drawing
  const isBusy = drawing.isAsking || drawing.isSaving
  const reasonId = useId()
  const guard = useLeaveGuard(drawing.isUnsaved && !isOver)
  useTitleFocusWhenOver(isOver)
  useTitleFocusWhenReplaced(drawing.replacedCount)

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
    content = <ClosedGame title={overText(session)} gamePath={gamePath} />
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
          key={`${String(drawing.drawCount)} ${String(drawing.replacedCount)}`}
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
    content = <ClosedGame title={errorText(failure)} titleId={reasonId} gamePath={gamePath} />
  } else {
    content = <LoadError reason={errorText(failure)} reasonId={reasonId} onRetry={retry} />
  }

  return (
    <DetailScreen
      title={TITLE}
      subtitle={board && !isOver ? subtitleOf(board) : undefined}
      parentPath={gamePath}
      onLeave={guard.onLeave}
      footer={board && !isOver ? <DrawActions drawing={drawing} reasonId={reasonId} /> : undefined}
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

type DrawActionsProps = {
  drawing: ReturnType<typeof useDraw>
  /** Of the only text that says why the teams cannot be saved, here or in the place of the teams. */
  reasonId: string
}

function DrawActions({ drawing, reasonId }: DrawActionsProps) {
  const { mode, failure, hasFailedToOpen, saveRefusal, isAsking, isDrawing, isSaving, canSave } = drawing
  const isRefused = saveRefusal !== null || (failure !== null && !canSave)
  return (
    <ActionBar>
      {failure && !hasFailedToOpen ? <SaveFailure id={reasonId} error={failure} /> : null}
      {saveRefusal ? <ErrorMessage id={reasonId}>{saveRefusalText(saveRefusal)}</ErrorMessage> : null}
      {/* An answer can lock the button that has the keyboard focus, which it then keeps. */}
      <div className="flex flex-wrap gap-2 *:flex-1 *:aria-disabled:opacity-45">
        <SaveButton
          variant="secondary"
          isSaving={isDrawing}
          disabled={isAsking || isSaving}
          focusableWhenDisabled
          onClick={() => drawing.draw(mode)}
        >
          {isDrawing ? null : <Icon path={iconPath("draw")} />}
          Ressortear
        </SaveButton>
        <SaveButton
          isSaving={isSaving}
          disabled={isAsking || !canSave}
          focusableWhenDisabled
          aria-describedby={isRefused ? reasonId : undefined}
          onClick={drawing.save}
        >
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
      <ClosedGame title="Só quem é admin ou moderador sorteia os times." gamePath={gamePath} />
    </DetailScreen>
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

/** The row or the sheet that had the focus leaves with the old teams. */
function useTitleFocusWhenReplaced(replacedCount: number): void {
  useEffect(() => {
    if (replacedCount > 0 && document.activeElement === document.body) focusTitle()
  }, [replacedCount])
}

function overText({ status }: Session): string {
  return status === "canceled" ? "Este jogo foi cancelado." : "A 1ª partida já começou. Os times estão definidos."
}

function subtitleOf({ teams }: DrawBoard): string {
  const playerCount = teams.reduce((count, { players }) => count + players.length, 0)
  return `${String(playerCount)} de linha · ${String(teams.length)} times`
}
