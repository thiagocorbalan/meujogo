import { useId, useRef, useState, type RefObject } from "react"
import type { ClosingPreview, GroupRole, Session } from "@meujogo/shared"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { HeroAction } from "@meujogo/ui/components/mj/hero"
import { StandingsTable } from "@meujogo/ui/components/mj/standings-table"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@meujogo/ui/components/ui/alert-dialog"
import { Button } from "@meujogo/ui/components/ui/button"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ApiError, codeOf, errorText } from "../../lib/api-client"
import { useSettled } from "../../lib/use-settled"
import { SaveFailure } from "../courts/save-failure"
import { SaveButton } from "../forms/save-button"
import { closingPreviewQuery, useCloseSession, useClosingOutcome } from "./closing-queries"
import { championsText, closingFailureText, ONLY_ADMIN_CLOSES } from "./closing-texts"
import { isSavingSession } from "./session-queries"
import { canClose, isHeldForAdmin } from "./session-status"
import { championsOf, standingsRows } from "./standings-rows"

const LABEL = "Encerrar a sessão"
const SHOWN_TEAMS = 3
/** The question stays open and tells it next to the new ranking, so a toast would say it twice. */
const STANDINGS_CHANGED = "standings_changed"

type ClosingOptions = { slug: string; session: Session; role: GroupRole; accountId: string }

type Closing = ReturnType<typeof useClosing>

/** Kept where nothing takes it away while the question is open, which the button that asks does not have to be. */
export function useClosing({ slug, session, role, accountId }: ClosingOptions) {
  const closing = useCloseSession(slug, session.id, accountId)
  const [isAsking, setIsAsking] = useState(false)
  const askRef = useRef<HTMLButtonElement>(null)
  // Or it would come back by itself with the last match.
  if (isAsking && isHeldForAdmin(session, role)) setIsAsking(false)

  return {
    slug,
    session,
    role,
    closing,
    isAsking,
    askRef,
    ask() {
      closing.reset()
      setIsAsking(true)
    },
    dismiss: () => setIsAsking(false),
  }
}

type AskToCloseProps = {
  state: Closing
  /** Whether the button is the one of the hero, and not an action in text. */
  isInHero?: boolean
  isBusy?: boolean
}

export function AskToClose({ state, isInHero, isBusy }: AskToCloseProps) {
  const { session, role, askRef, ask } = state
  const reasonId = useId()
  const isBlocked = isHeldForAdmin(session, role)
  if (!canClose(session)) return null
  if (isInHero) {
    return (
      <HeroAction ref={askRef} onClick={ask}>
        {LABEL}
      </HeroAction>
    )
  }
  return (
    <div className="flex flex-col items-center gap-1 *:data-[slot=button]:w-full">
      <Button
        ref={askRef}
        variant="ghost"
        disabled={isBlocked || isBusy}
        focusableWhenDisabled
        aria-describedby={isBlocked ? reasonId : undefined}
        onClick={ask}
        className="aria-disabled:opacity-45"
      >
        {LABEL}
      </Button>
      {isBlocked ? (
        <p id={reasonId} className="text-sm text-muted-foreground">
          {ONLY_ADMIN_CLOSES}
        </p>
      ) : null}
    </div>
  )
}

type ClosingDialogProps = {
  state: Closing
  /** What takes the focus once the session is closed; without it, the title. */
  outcomeRef?: RefObject<HTMLElement | null>
}

export function ClosingDialog({ state, outcomeRef }: ClosingDialogProps) {
  const { slug, session, closing, isAsking, askRef, dismiss } = state
  const isAvailable = canClose(session)

  /** The button that asked is gone, and what changed is at the top of the page. */
  function showOutcome() {
    if (!isAsking) return
    dismiss()
    window.scrollTo(0, 0)
    // The reminder can already be open.
    if (document.activeElement?.closest('[role="dialog"]')) return
    const target = outcomeRef?.current ?? document.querySelector("h1")
    target?.focus({ preventScroll: true })
  }

  return (
    <AlertDialog
      open={isAsking && isAvailable}
      onOpenChange={(open) => (open || closing.isPending ? undefined : dismiss())}
      // Before it is closed, the page cannot scroll.
      onOpenChangeComplete={(open) => (open || isAvailable ? undefined : showOutcome())}
    >
      {/* The button can be another one by now, or still on its way. */}
      <AlertDialogContent finalFocus={() => isAvailable && (askRef.current ?? document.querySelector("h1"))}>
        <ClosingQuestion slug={slug} session={session} closing={closing} />
      </AlertDialogContent>
    </AlertDialog>
  )
}

type CloseSessionProps = ClosingOptions & Pick<ClosingDialogProps, "outcomeRef">

/** For who runs the game. Stays on the screen in every status, because the question only goes away after it changes. */
export function CloseSession({ outcomeRef, ...options }: CloseSessionProps) {
  const state = useClosing(options)
  return (
    <>
      <AskToClose state={state} />
      <ClosingDialog state={state} outcomeRef={outcomeRef} />
    </>
  )
}

type ClosingQuestionProps = { slug: string; session: Session; closing: ReturnType<typeof useCloseSession> }

/** Mounted with each opening, so that it never starts from what an earlier one read. */
function ClosingQuestion({ slug, session, closing }: ClosingQuestionProps) {
  const queryClient = useQueryClient()
  const { data, isError, error, isFetching, refetch } = useQuery(closingPreviewQuery(slug, session.id))
  const { outcome } = useClosingOutcome(session.id)
  const preview = isError ? undefined : data
  const hasChanged = codeOf(closing.error) === STANDINGS_CHANGED
  const readFailure = isError ? error : null
  // With no ranking to check, the reason is the one of the read.
  const failure = hasChanged ? (readFailure ?? closing.error) : (closing.error ?? readFailure)
  const failureText = closing.error && closingFailureText(closing.error, { isInDoubt: outcome === "in_doubt" })
  // The button that confirms takes the place of others, and the ranking the place of another.
  const settled = useSettled(preview ? JSON.stringify(preview.standings) : isError ? "failure" : "loading")

  function confirm({ standings }: ClosingPreview) {
    if (isSavingSession(queryClient, slug)) return
    closing.mutate(
      { standings },
      {
        onError: (refusal) => {
          if (codeOf(refusal) === STANDINGS_CHANGED) return
          // The new status, or the new role, closes the question, and the reason would go with it.
          if (refusal instanceof ApiError && [403, 409].includes(refusal.status)) toast.error(errorText(refusal))
        },
      }
    )
  }

  return (
    <>
      <AlertDialogHeader className="shrink-0">
        <AlertDialogTitle>Encerrar a sessão?</AlertDialogTitle>
        <AlertDialogDescription>A classificação fica assim e o ELO é aplicado agora.</AlertDialogDescription>
      </AlertDialogHeader>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
        {preview ? (
          <>
            <StandingsTable
              compact
              label="Classificação"
              teams={standingsRows(session.teams, preview.standings, preview.champions).slice(0, SHOWN_TEAMS)}
            />
            <p className="px-1 text-sm font-bold wrap-anywhere text-foreground">
              {championsText(championsOf(session.teams, preview))}
            </p>
          </>
        ) : isError ? null : (
          <div role="status" aria-label="Carregando a classificação" className="flex flex-col gap-3">
            <Skeleton className="h-53 rounded-xl" />
            <Skeleton className="h-5 w-48" />
          </div>
        )}
        {failureText ? <ErrorMessage>{failureText}</ErrorMessage> : failure ? <SaveFailure error={failure} /> : null}
      </div>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={closing.isPending}>Continuar</AlertDialogCancel>
        <SaveButton
          isSaving={closing.isPending || ((isError || hasChanged) && isFetching)}
          disabled={!preview && !isError}
          onClick={settled(() => (preview ? confirm(preview) : void refetch()))}
        >
          {isError ? "Tentar de novo" : "Encerrar sessão"}
        </SaveButton>
      </AlertDialogFooter>
    </>
  )
}
