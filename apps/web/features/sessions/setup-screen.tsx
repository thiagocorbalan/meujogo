"use client"

import { useEffect, useRef } from "react"
import { useParams, useRouter } from "next/navigation"
import type { GroupRole, Session } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { iconPath } from "@meujogo/ui/icons"
import { courtName } from "../courts/court-names"
import { LeaveDialog } from "../forms/leave-dialog"
import { SaveButton } from "../forms/save-button"
import { DetailScreen } from "../group-shell/detail-screen"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { useSessionLive } from "../live/use-session-live"
import { useLeaveGuard } from "../navigation/use-leave-guard"
import { ClosedGame, useTitleFocusWhenOver } from "./closed-game"
import { EmptyGoalSheet } from "./empty-goal-sheet"
import { FreshGame } from "./fresh-game"
import { SessionLoading } from "./session-loading"
import { matchPath, sessionPath } from "./session-paths"
import { useReloadSession, useStartMatch } from "./session-queries"
import { isOperatorRole } from "./session-roles"
import { openMatchOf } from "./session-status"
import { isDrawn, type DrawnSession, type SetupErrors } from "./setup-draft"
import { SetupFailure } from "./setup-failure"
import { SetupFormat } from "./setup-format"
import { SetupGoalkeepers } from "./setup-goalkeepers"
import { SetupMatch } from "./setup-match"
import { SetupVests } from "./setup-vests"
import { useSetup } from "./use-setup"

const TITLE = "Preparo da 1ª partida"

export function SetupScreen() {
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
  return (
    <FreshGame key={`${accountId} ${sessionId}`} title={TITLE} slug={slug} id={sessionId}>
      {(session) => <GameSetup slug={slug} role={role} session={session} accountId={accountId} />}
    </FreshGame>
  )
}

type GameSetupProps<Game = Session> = { slug: string; role: GroupRole; session: Game; accountId: string }

function GameSetup({ session, ...props }: GameSetupProps) {
  const reload = useReloadSession(props.slug, session.id)
  const starting = useStartMatch(props.slug, session.id, props.accountId)
  const startedId = starting.data?.id ?? openMatchOf(session)?.id
  const gamePath = sessionPath(props.slug, session.id)
  const isOver = session.status !== "drawn"
  useTitleFocusWhenOver(isOver)
  useSessionLive(props.slug, session.id, { staysWhenSessionIsOver: true })

  if (startedId) return <LeadFromSetup path={matchPath(props.slug, session.id, startedId)} gamePath={gamePath} />
  if (session.status === "closed") return <LeadFromSetup path={gamePath} gamePath={gamePath} />
  if (isDrawn(session)) return <OpenSetup {...props} session={session} starting={starting} />
  return (
    <DetailScreen title={TITLE} parentPath={gamePath}>
      {isOver ? <ClosedGame title={overText(session)} gamePath={gamePath} /> : <LoadError onRetry={reload} />}
    </DetailScreen>
  )
}

/** To the match, started here or on another device, or to the result of a session that is over. */
function LeadFromSetup({ path, gamePath }: { path: string; gamePath: string }) {
  const router = useRouter()
  useEffect(() => router.replace(path), [router, path])

  return (
    <DetailScreen title={TITLE} parentPath={gamePath}>
      <SessionLoading />
    </DetailScreen>
  )
}

type OpenSetupProps = GameSetupProps<DrawnSession> & { starting: ReturnType<typeof useStartMatch> }

function OpenSetup({ slug, role, session, accountId, starting }: OpenSetupProps) {
  const setup = useSetup({ slug, session, accountId, canAddToVenue: isAdminRole(role), starting })
  const { draft, errors, isSaving, emptyGoal } = setup
  const guard = useLeaveGuard(setup.isUnsaved)
  const contentRef = useErrorFocus(errors)

  return (
    <DetailScreen
      title={TITLE}
      subtitle={courtName(session.venue)}
      parentPath={sessionPath(slug, session.id)}
      onLeave={guard.onLeave}
      footer={<SetupActions setup={setup} />}
    >
      {/* Always here, because a live region that arrives with its text is not read out. */}
      <p role="status" aria-label="Andamento do preparo" className="sr-only">
        {setup.news}
      </p>
      {/* The margins keep what has the focus clear of the header and of the action bar, which stay over it. */}
      <div ref={contentRef} className="flex flex-col gap-6 [&_:is(button,[data-invalid])]:scroll-mt-20 [&_:is(button,[data-invalid])]:scroll-mb-48">
        <SetupVests
          teams={draft.teams}
          vestSet={session.setup.vestSet}
          isAdmin={isAdminRole(role)}
          errors={errors.vests}
          taken={setup.taken}
          isBusy={isSaving}
          onChange={setup.pickVest}
        />
        {draft.goals.length > 0 ? (
          <SetupGoalkeepers
            session={session}
            draft={draft}
            errors={errors.goals}
            isBusy={isSaving}
            onChange={setup.pickGoalkeeper}
          />
        ) : null}
        {draft.format ? <SetupFormat format={draft.format} isBusy={isSaving} onChange={setup.pickFormat} /> : null}
        <SetupMatch draft={draft} errors={errors.sides} isBusy={isSaving} onChange={setup.pickTeam} />
      </div>
      <EmptyGoalSheet
        goal={emptyGoal}
        session={session}
        failure={setup.failure}
        isSaving={isSaving}
        onFill={setup.fillGoal}
        onLeaveEmpty={setup.leaveEmpty}
        onDismiss={setup.dismissGoal}
      />
      <LeaveDialog open={guard.isAsking} onStay={guard.stay} onLeave={guard.leave} />
    </DetailScreen>
  )
}

function SetupActions({ setup }: { setup: ReturnType<typeof useSetup> }) {
  const { draft, failure, errors, haveTeamsChanged, hasFormatChanged, emptyGoal, isSaving, isStarting, save, start } = setup
  return (
    <ActionBar>
      {haveTeamsChanged ? (
        <ErrorMessage>Os times mudaram. Confira o preparo e salve de novo.</ErrorMessage>
      ) : hasFormatChanged ? (
        <ErrorMessage>O formato mudou em outro aparelho. Confira antes de começar.</ErrorMessage>
      ) : errors.other ? (
        <ErrorMessage>{errors.other}</ErrorMessage>
      ) : failure && !emptyGoal && !hasErrors(errors) ? (
        <SetupFailure error={failure} />
      ) : null}
      <p className="pb-2 text-sm text-muted-foreground">
        {draft.format
          ? "A cor, os goleiros e o formato travam quando a partida começar."
          : "A cor e os goleiros travam quando a partida começar."}
      </p>
      <div className="flex flex-wrap gap-2 *:flex-1">
        <SaveButton isSaving={isStarting} disabled={isSaving} onClick={start}>
          {isStarting ? null : <Icon path={iconPath("whistle")} />}
          Começar a partida
        </SaveButton>
        <SaveButton variant="secondary" isSaving={isSaving && !isStarting} disabled={isSaving} onClick={save}>
          Salvar preparo
        </SaveButton>
      </div>
    </ActionBar>
  )
}

/** Takes who tried to save to the first thing to fix. */
function useErrorFocus(errors: SetupErrors) {
  const contentRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!hasErrors(errors)) return
    const invalid = contentRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"] button')
    invalid?.focus({ preventScroll: true })
    // The whole field, because the text is under what gets the focus.
    invalid?.closest('[data-invalid="true"]')?.scrollIntoView({ block: "nearest" })
  }, [errors])
  return contentRef
}

/** On the fields, where the text is next to what is wrong. */
function hasErrors({ vests, goals, sides }: SetupErrors): boolean {
  return [vests, goals, sides].some((errors) => Object.keys(errors).length > 0)
}

function overText({ status }: Session): string {
  if (status === "canceled") return "Este jogo foi cancelado."
  if (status === "preparing") return "Sorteie os times antes de preparar a 1ª partida."
  return "A 1ª partida já começou. O preparo está definido."
}
