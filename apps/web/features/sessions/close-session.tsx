import { useId, useState, type RefObject } from "react"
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
/** Refused with the question still to be answered, over the ranking of now. */
const STANDINGS_CHANGED = "standings_changed"

type CloseSessionProps = {
  slug: string
  session: Session
  role: GroupRole
  email: string
  /** Whether the button is the one of the hero, and not an action in text. */
  isInHero?: boolean
  isBusy?: boolean
  /** What takes the focus once the session is closed; without it, the title. */
  outcomeRef?: RefObject<HTMLElement | null>
}

/** For who runs the game. Stays on the screen in every status, because the question only goes away after it changes. */
export function CloseSession({ slug, session, role, email, isInHero, isBusy, outcomeRef }: CloseSessionProps) {
  const closing = useCloseSession(slug, session.id, email)
  const [isAsking, setIsAsking] = useState(false)
  const reasonId = useId()
  const isAvailable = canClose(session)
  const isBlocked = isHeldForAdmin(session, role)
  // Or it would come back by itself with the last match.
  if (isAsking && isBlocked) setIsAsking(false)

  function ask() {
    closing.reset()
    setIsAsking(true)
  }

  /** The button that asked is gone, and what changed is at the top of the page. */
  function showOutcome() {
    if (!isAsking) return
    setIsAsking(false)
    window.scrollTo(0, 0)
    // The reminder can already be open.
    if (document.activeElement?.closest('[role="dialog"]')) return
    const target = outcomeRef?.current ?? document.querySelector("h1")
    target?.focus({ preventScroll: true })
  }

  return (
    <>
      {!isAvailable ? null : isInHero ? (
        <HeroAction onClick={ask}>{LABEL}</HeroAction>
      ) : (
        <div className="flex flex-col items-center gap-1 *:data-[slot=button]:w-full">
          <Button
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
      )}
      <AlertDialog
        open={isAsking && isAvailable}
        onOpenChange={(open) => (open || closing.isPending ? undefined : setIsAsking(false))}
        // Before it is closed, the page cannot scroll.
        onOpenChangeComplete={(open) => (open || isAvailable ? undefined : showOutcome())}
      >
        <AlertDialogContent finalFocus={() => isAvailable}>
          <ClosingQuestion slug={slug} session={session} closing={closing} />
        </AlertDialogContent>
      </AlertDialog>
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
