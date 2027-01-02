"use client"

import { useEffect, useRef, type RefObject } from "react"
import { useParams, useRouter } from "next/navigation"
import type { GroupRole, NextMatch, Session } from "@meujogo/shared"
import { ConnectionStatus } from "@meujogo/ui/components/mj/connection-status"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQuery, type UseQueryResult } from "@tanstack/react-query"
import { BehindModals } from "../../lib/behind-modals"
import { SettledArea } from "../../lib/settled-area"
import { useSettled } from "../../lib/use-settled"
import type { ConnectionView } from "../connection/connection-view"
import { useConnection } from "../connection/use-connection"
import { LeaveDialog } from "../forms/leave-dialog"
import { DetailScreen } from "../group-shell/detail-screen"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { NextLineup } from "../lineup/next-lineup"
import { useSessionLive } from "../live/use-session-live"
import { focusTitle } from "../navigation/focus-title"
import { useLeaveGuard } from "../navigation/use-leave-guard"
import { ChangeNotice } from "./change-notice"
import { AskToClose, ClosingDialog, useClosing } from "./close-session"
import { ClosedGame } from "./closed-game"
import { EmptyGoalSheet } from "./empty-goal-sheet"
import { FreshGame } from "./fresh-game"
import { LOST_TOAST_ID } from "./lineup-writes"
import { NewTeamSheet } from "./new-team-sheet"
import { lastTeamsOf, LastMatchHero, NextMatchHero } from "./next-match-hero"
import { nextMatchQuery, type TimedNextMatch } from "./next-match-queries"
import { CHOOSE_QUEUE_TEAM, CHOOSE_WHO_LEAVES, lostChoiceText, ONLY_ADMIN_CHOOSES, openMatchText, sessionOverText } from "./next-match-texts"
import { changesBetween, changesWhileForming, teamsInGame } from "./next-match-view"
import { NextMatchup } from "./next-matchup"
import { NextQueue, WaitingTeams } from "./next-queue"
import { QueueRotation } from "./queue-rotation"
import { SessionLoading } from "./session-loading"
import { matchPath, sessionPath } from "./session-paths"
import { useStartMatch } from "./session-queries"
import { isOperatorRole } from "./session-roles"
import { openMatchOf } from "./session-status"
import { SetupFailure } from "./setup-failure"
import { useGapNews } from "./use-gap-news"
import { useNewTeam } from "./use-new-team"
import { useNextMatch } from "./use-next-match"
import { useQueueRotation } from "./use-queue-rotation"

const TITLE = "Próxima partida"

export function NextMatchScreen() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const { group, signedIn } = useCurrentGroup()
  if (!group || !signedIn) return null

  const { slug, role } = group
  const { id: accountId } = signedIn.account
  if (!isOperatorRole(role)) {
    const gamePath = sessionPath(slug, sessionId)
    return (
      <DetailScreen title={TITLE} parentPath={gamePath}>
        <ClosedGame title="Só quem é admin ou moderador prepara a partida." gamePath={gamePath} />
      </DetailScreen>
    )
  }
  // What is on the screen belongs to who chose it, and outlives a change between the roles that operate the game.
  return <OpenNextMatch key={`${accountId} ${sessionId}`} slug={slug} id={sessionId} role={role} accountId={accountId} />
}

type OperatorProps = { slug: string; role: GroupRole; accountId: string }

function OpenNextMatch({ id, ...props }: OperatorProps & { id: string }) {
  // Here, and not with the session read, so that the two are read at once.
  const upcoming = useQuery(nextMatchQuery(props.slug, id))
  return (
    <FreshGame title={TITLE} slug={props.slug} id={id}>
      {(session) => <Upcoming {...props} session={session} upcoming={upcoming} />}
    </FreshGame>
  )
}

type UpcomingProps = OperatorProps & { session: Session; upcoming: UseQueryResult<TimedNextMatch> }

function Upcoming({ session, upcoming, ...props }: UpcomingProps) {
  const { slug, accountId } = props
  const { data: next, error, refetch } = upcoming
  const starting = useStartMatch(slug, session.id, accountId)
  const isUnsavedRef = useRef(false)
  const unsavedChangeRef = useRef<string | null>(null)
  const gamePath = sessionPath(slug, session.id)
  const openMatch = openMatchOf(session)
  const startedId = starting.data?.id ?? openMatch?.id
  // The two are read apart, and one can be from before the last match ended, or was a draw.
  const isCurrent = next?.step != null && next.step !== "tiebreak" && next.lastMatchId === session.matches.at(-1)?.id
  const isLimitReached = isCurrent && next.step === "limit_reached"
  const isOver = startedId !== undefined || session.status !== "in_progress"
  const live = useSessionLive(slug, session.id, { staysWhenSessionIsOver: true })
  const connection = useConnection({ sessionId: session.id, live, isShown: isCurrent })
  const closing = useClosing({ ...props, session, closingBlock: connection.closingBlock })
  // Or it would come back by itself after the match.
  if (closing.isAsking && isOver) closing.dismiss()

  useEffect(() => {
    if (isLimitReached) unsavedChangeRef.current = null
  }, [isLimitReached])

  if (startedId) {
    const reason = starting.data || !openMatch ? undefined : openMatchText(openMatch)
    return (
      <Lead
        path={matchPath(slug, session.id, startedId)}
        gamePath={gamePath}
        reason={reason}
        lostText={reason}
        isUnsavedRef={isUnsavedRef}
        unsavedChangeRef={unsavedChangeRef}
      />
    )
  }
  if (session.status !== "in_progress") {
    return (
      <Lead
        path={gamePath}
        gamePath={gamePath}
        reason={sessionOverText(session.status)}
        lostText={lostChoiceText(session.status)}
        isUnsavedRef={isUnsavedRef}
        unsavedChangeRef={unsavedChangeRef}
      />
    )
  }

  return (
    <>
      {!isCurrent ? (
        <BehindModals>
          <DetailScreen title={TITLE} parentPath={gamePath}>
            {error ? <LoadError onRetry={() => void refetch()} /> : <SessionLoading />}
          </DetailScreen>
        </BehindModals>
      ) : isLimitReached ? (
        <BehindModals>
          <DetailScreen title={TITLE} parentPath={gamePath}>
            <div className="flex flex-col gap-4">
              <ConnectionStatus {...connection.band} />
              <SettledArea content={connection.bandSize} onlyAfterChange>
                <LastMatchHero session={session} action={<AskToClose state={closing} isInHero />} />
              </SettledArea>
            </div>
          </DetailScreen>
        </BehindModals>
      ) : (
        <BetweenMatches
          key={next.lastMatchId}
          {...props}
          session={session}
          next={next}
          starting={starting}
          closing={closing}
          connection={connection}
          isUnsavedRef={isUnsavedRef}
          unsavedChangeRef={unsavedChangeRef}
        />
      )}
      {/* Outlives what is behind it, which a match played meanwhile replaces. */}
      <ClosingDialog state={closing} />
    </>
  )
}

type LeadProps = {
  path: string
  gamePath: string
  /** Why the screen leads elsewhere, when it was not this person who did it. */
  reason?: string
  /** The same, for who had chosen something that is lost. */
  lostText?: string
  isUnsavedRef: RefObject<boolean>
  /** What a sheet was telling that was not saved. */
  unsavedChangeRef: RefObject<string | null>
}

function Lead({ path, gamePath, reason, lostText, isUnsavedRef, unsavedChangeRef }: LeadProps) {
  const router = useRouter()
  useEffect(() => {
    const unsavedChange = unsavedChangeRef.current
    if (reason && unsavedChange) toast.info(`${reason} ${unsavedChange}`)
    else if (lostText && isUnsavedRef.current) toast.info(lostText, { id: LOST_TOAST_ID })
    isUnsavedRef.current = false
    unsavedChangeRef.current = null
    // The button that led here is gone.
    if (document.activeElement === document.body) focusTitle()
    router.replace(path)
  }, [router, path, reason, lostText, isUnsavedRef, unsavedChangeRef])

  return (
    <DetailScreen title={TITLE} parentPath={gamePath}>
      <SessionLoading />
    </DetailScreen>
  )
}

type BetweenMatchesProps = OperatorProps & {
  session: Session
  next: TimedNextMatch
  starting: ReturnType<typeof useStartMatch>
  closing: ReturnType<typeof useClosing>
  connection: ConnectionView
  /** Kept for when the screen has to lead to another one. */
  isUnsavedRef: RefObject<boolean>
  unsavedChangeRef: RefObject<string | null>
}

function BetweenMatches({
  slug,
  role,
  accountId,
  session,
  next,
  starting,
  closing,
  connection,
  isUnsavedRef,
  unsavedChangeRef,
}: BetweenMatchesProps) {
  const { step, suggestion, rotation, waitingTeams } = next
  const isAdmin = isAdminRole(role)
  const gap = { session, next }
  const news = useGapNews(slug, gap)
  const choices = useNextMatch({ slug, gap, accountId, starting, news })
  const queueRotation = useQueueRotation({ slug, gap, accountId, news, begin: choices.begin })
  const { pair, isSwapped, failure, isStarting, isFilling } = choices
  const newTeam = useNewTeam({ slug, session, accountId, next, onForming: followForming })
  const isBusy = isStarting || isFilling || queueRotation.isSaving || newTeam.isForming
  const hasUnsaved = isSwapped || queueRotation.leavingIds.length > 0 || newTeam.hasChosenVest
  const guard = useLeaveGuard(hasUnsaved)
  const settled = useSettled([step, pair?.teamAId, pair?.teamBId, ...news.texts].join())
  const formRef = useRef<HTMLButtonElement>(null)
  const lastTeams = lastTeamsOf(session)
  const isPending = step === "queue_team" || step === "leaving"
  const isRotated = waitingTeams.length === 0 && session.config.leftoverPolicy === "rotate_loser"
  useTitleFocusAfter(isPending)

  function followForming() {
    news.beginWrite()
    return (isFormed: boolean) => {
      const changesOf = isFormed ? changesWhileForming : changesBetween
      news.tell(changesOf(gap, news.endWrite(), isSwapped ? pair : null))
    }
  }

  useEffect(() => {
    isUnsavedRef.current = hasUnsaved
  }, [isUnsavedRef, hasUnsaved])

  return (
    <BehindModals>
      <DetailScreen
        title={TITLE}
        subtitle={`Partida ${String(session.matches.length + 1)} de ${String(session.plannedMatches)}`}
        parentPath={sessionPath(slug, session.id)}
        onLeave={guard.onLeave}
      >
        <div className="flex flex-col gap-6">
          <ConnectionStatus {...connection.band} />
          <SettledArea content={connection.bandSize} onlyAfterChange className="flex flex-col gap-6">
            <NextMatchHero
              session={session}
              next={next}
              blockedReason={blockedReasonOf(step, isAdmin)}
              isStarting={isStarting}
              isBusy={isBusy}
              onStart={settled(choices.start)}
            />
            <ChangeNotice changes={news.texts} />
            {failure && !choices.emptyGoal ? <SetupFailure error={failure} /> : null}
            {isPending ? (
              <QueueRotation
                rotation={rotation}
                teams={lastTeams}
                isAdmin={isAdmin}
                choices={queueRotation}
                isBusy={isBusy}
              />
            ) : null}
            {suggestion && pair ? (
              <NextMatchup
                next={next}
                suggestion={suggestion}
                pair={pair}
                isSwapped={isSwapped}
                lastTeams={lastTeams}
                changes={news.texts}
                isBusy={isBusy}
                onPick={choices.pickTeam}
              />
            ) : null}
            <NextQueue next={next} isRotated={isRotated} isBusy={isBusy} formRef={formRef} onForm={newTeam.open} />
            {pair ? <WaitingTeams next={next} pair={pair} /> : null}
            <NextLineup
              slug={slug}
              session={session}
              accountId={accountId}
              pair={suggestion && pair}
              isBusy={isBusy}
              begin={choices.begin}
              follow={choices.follow}
              unsavedChangeRef={unsavedChangeRef}
            />
            <AskToClose state={closing} isBusy={isBusy} />
          </SettledArea>
        </div>
        <EmptyGoalSheet
          goal={choices.emptyGoal}
          session={session}
          failure={failure}
          isSaving={isBusy}
          onFill={choices.fill}
          onLeaveEmpty={choices.leaveEmpty}
          onDismiss={choices.dismissGoal}
        />
        <NewTeamSheet
          newTeam={newTeam}
          teams={teamsInGame(gap)}
          returnFocus={() => formRef.current ?? document.querySelector("h1")}
        />
        <LeaveDialog open={guard.isAsking} onStay={guard.stay} onLeave={guard.leave} />
      </DetailScreen>
    </BehindModals>
  )
}

function blockedReasonOf(step: NextMatch["step"], isAdmin: boolean): string | null {
  if (step === "queue_team") return CHOOSE_QUEUE_TEAM
  if (step === "leaving") return isAdmin ? CHOOSE_WHO_LEAVES : ONLY_ADMIN_CHOOSES
  return null
}

/** What was pending leaves the screen, and would take the focus of the button that settled it. */
function useTitleFocusAfter(isPending: boolean): void {
  const wasPending = useRef(isPending)
  useEffect(() => {
    if (wasPending.current && !isPending && document.activeElement === document.body) focusTitle()
    wasPending.current = isPending
  }, [isPending])
}
