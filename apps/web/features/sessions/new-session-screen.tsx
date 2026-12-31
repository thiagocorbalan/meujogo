"use client"

import { useId } from "react"
import Link from "next/link"
import type { GroupSummary } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { Alert, AlertDescription, AlertTitle } from "@meujogo/ui/components/ui/alert"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { iconPath } from "@meujogo/ui/icons"
import { useQuery } from "@tanstack/react-query"
import { useAccess } from "../access/access-query"
import { courtsScreenPath } from "../courts/court-names"
import { courtsQuery } from "../courts/court-queries"
import { SaveFailure } from "../courts/save-failure"
import { SaveButton } from "../forms/save-button"
import { DetailScreen } from "../group-shell/detail-screen"
import { EmptyScreen } from "../group-shell/empty-screen"
import { LoadError } from "../group-shell/load-error"
import { tabPath } from "../group-shell/tabs"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { defaultDraft } from "./new-session-draft"
import { NewSessionForm } from "./new-session-form"
import { SameDayDialog } from "./same-day-dialog"
import { sessionPath } from "./session-paths"
import { currentSessionQuery } from "./session-queries"
import { isOperatorRole } from "./session-roles"
import { useNewSession } from "./use-new-session"

const TITLE = "Novo jogo"

export function NewSessionScreen() {
  const { group, signedIn } = useCurrentGroup()
  if (!group || !signedIn) return null

  return isOperatorRole(group.role) ? <Scheduling group={group} accountId={signedIn.account.id} /> : <Refused slug={group.slug} />
}

function Scheduling({ group: { slug }, accountId }: { group: GroupSummary; accountId: string }) {
  const formId = useId()
  const { reload: reloadAccess } = useAccess()
  const current = useQuery(currentSessionQuery(slug))
  const courts = useQuery(courtsQuery(slug))
  const activeCourts = courts.data?.filter(({ isArchived }) => !isArchived)
  const running = current.data?.session?.status === "in_progress" ? current.data.session : null
  const { formRef, draft, errors, edit, submit, isLocked, isSaving, failure, sameDay } = useNewSession({
    slug,
    accountId,
    defaults: defaultDraft(current.data, activeCourts),
    isBlocked: running !== null,
  })
  const unread = [current, courts].filter(({ data }) => data === undefined)
  const isReady = current.data !== undefined && activeCourts !== undefined && activeCourts.length > 0

  function retry() {
    reloadAccess()
    unread.forEach((query) => void query.refetch())
  }

  return (
    <DetailScreen
      title={TITLE}
      parentPath={tabPath(slug, "game")}
      footer={
        isReady ? (
          <ActionBar>
            {failure ? <SaveFailure error={failure} /> : null}
            <SaveButton
              type="submit"
              form={formId}
              isSaving={isSaving}
              disabled={isLocked}
              // The lock can come as the answer to this very button, which then keeps the keyboard focus.
              focusableWhenDisabled
              className="aria-disabled:opacity-45"
            >
              Marcar o jogo
            </SaveButton>
          </ActionBar>
        ) : undefined
      }
    >
      {isReady ? (
        <div className="flex flex-col gap-6">
          {running && isLocked ? <RunningNotice path={sessionPath(slug, running.id)} /> : null}
          <NewSessionForm
            id={formId}
            ref={formRef}
            draft={draft}
            errors={errors}
            courts={activeCourts}
            planned={current.data.newSession}
            onEdit={edit}
            onSubmit={submit}
            isLocked={isLocked}
            isSaving={isSaving}
          />
        </div>
      ) : activeCourts?.length === 0 ? (
        <NoCourt slug={slug} />
      ) : unread.some(({ error }) => error) ? (
        <LoadError onRetry={retry} />
      ) : (
        <FormLoading />
      )}
      {sameDay.question ? (
        <SameDayDialog
          question={sameDay.question}
          open={sameDay.isAsking}
          onCancel={sameDay.giveUp}
          onConfirm={sameDay.confirm}
        />
      ) : null}
    </DetailScreen>
  )
}

function RunningNotice({ path }: { path: string }) {
  return (
    <Alert>
      <Icon path={iconPath("info")} />
      <AlertTitle>Tem um jogo rolando agora.</AlertTitle>
      <AlertDescription>
        <Link
          href={path}
          replace
          className="inline-flex min-h-11 items-center rounded-sm font-semibold text-ink outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          Abrir o jogo
        </Link>
      </AlertDescription>
    </Alert>
  )
}

function NoCourt({ slug }: { slug: string }) {
  return (
    <EmptyScreen
      title="Nenhuma quadra ativa."
      description="Para marcar o jogo, o grupo precisa de uma quadra."
      action={
        <Link href={courtsScreenPath(slug)} className={buttonVariants()}>
          Ver quadras
        </Link>
      }
    />
  )
}

function Refused({ slug }: { slug: string }) {
  const gamePath = tabPath(slug, "game")
  return (
    <DetailScreen title={TITLE} parentPath={gamePath}>
      <EmptyScreen
        title="Só quem é admin ou moderador marca jogo."
        action={
          <Link href={gamePath} replace className={buttonVariants()}>
            Ir para a aba Jogo
          </Link>
        }
      />
    </DetailScreen>
  )
}

function FormLoading() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-5 rounded-xl bg-surface p-4">
      {Array.from({ length: 2 }, (_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-input rounded-lg" />
        </div>
      ))}
    </div>
  )
}
