"use client"

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react"
import {
  closeSeasonRequestSchema,
  seasonClosingBlockSchema,
  type GroupDetail,
  type GroupSummary,
  type SeasonClosingPreview,
} from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { TextField } from "@meujogo/ui/components/mj/text-field"
import { Alert, AlertDescription } from "@meujogo/ui/components/ui/alert"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { ApiError, codeOf, errorText, fieldErrorsOf } from "../../lib/api-client"
import { useAccess } from "../access/access-query"
import { BlockedReason } from "../forms/blocked-reason"
import { Panel } from "../forms/panel"
import { SaveButton } from "../forms/save-button"
import { DetailScreen } from "../group-shell/detail-screen"
import { EmptyScreen } from "../group-shell/empty-screen"
import { groupQuery } from "../group-shell/group-queries"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { isPreviousScreen } from "../group-shell/screen-history"
import { seasonTitle } from "../group-shell/season-title"
import { tabPath } from "../group-shell/tabs"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { useNavigation } from "../navigation/navigation"
import { CloseSeasonDialog } from "./close-season-dialog"
import { isClosingSeason, SEASON_CLOSED, seasonClosingPreviewQuery, useCloseSeason } from "./season-queries"
import { SeasonSummary } from "./season-summary"
import { BLOCK_REASONS, movingSessionsText } from "./season-texts"
import { StaleNotice } from "./stale-notice"

const TITLE = "Encerrar temporada"

type OpenSeason = GroupDetail["season"]

export function CloseSeasonScreen() {
  const { group, signedIn } = useCurrentGroup()

  return group && signedIn ? (
    <OpenSeasonClosing key={group.slug} group={group} accountId={signedIn.account.id} />
  ) : null
}

function OpenSeasonClosing({ group: { slug, role }, accountId }: { group: GroupSummary; accountId: string }) {
  const { data: group, error, refetch } = useQuery(groupQuery(slug))
  // Kept as it was, because trying again after the season closed would otherwise close the one that followed it.
  const [season, setSeason] = useState<OpenSeason>()
  if (!season && group) setSeason(group.season)

  if (!isAdminRole(role)) {
    return (
      <ClosingFrame slug={slug}>
        <LeadToRanking slug={slug} title="Só quem é admin encerra a temporada." />
      </ClosingFrame>
    )
  }
  if (season) return <SeasonClosing slug={slug} season={season} accountId={accountId} />
  return (
    <ClosingFrame slug={slug}>{error ? <LoadError onRetry={() => void refetch()} /> : <ClosingLoading />}</ClosingFrame>
  )
}

function SeasonClosing({ slug, season, accountId }: { slug: string; season: OpenSeason; accountId: string }) {
  const navigation = useNavigation()
  const queryClient = useQueryClient()
  const { reload: reloadAccess } = useAccess()
  const formId = useId()
  const nameRef = useRef<HTMLInputElement>(null)
  const [typedName, setTypedName] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string>()
  const [isAsking, setIsAsking] = useState(false)
  const closing = useCloseSeason({
    slug,
    seasonId: season.id,
    accountId,
    onClosed: (next) => toast.success(`${seasonTitle(next.name)} aberta.`),
  })
  const isClosing = closing.isPending || closing.isSuccess
  const preview = useQuery({
    ...seasonClosingPreviewQuery(slug, season.id),
    // Once it may be closed there is nothing to preview, and the refusal would take the question away.
    enabled: !isClosing && !closing.isInDoubt,
  })

  if (codeOf(preview.error) === SEASON_CLOSED) {
    return (
      <ClosingFrame slug={slug} season={season}>
        <LeadToRanking slug={slug} title={errorText(preview.error)} />
      </ClosingFrame>
    )
  }

  function retry() {
    reloadAccess()
    void preview.refetch()
  }

  if (!preview.data) {
    return (
      <ClosingFrame slug={slug} season={season}>
        {preview.error ? <LoadError reason={errorText(preview.error)} onRetry={retry} /> : <ClosingLoading />}
      </ClosingFrame>
    )
  }

  const { suggestedName, movingSessions, blockedBy } = preview.data
  const name = typedName ?? suggestedName
  const blockedReason = blockedBy ? BLOCK_REASONS[blockedBy] : undefined

  function ask(event: FormEvent) {
    event.preventDefault()
    if (blockedReason || isClosing) return
    const { data: request, error } = closeSeasonRequestSchema.safeParse({ nextName: name })
    if (!request) {
      setNameError(error.issues[0]?.message)
      nameRef.current?.focus()
      return
    }
    // Another suggestion does not change what the person is about to confirm.
    setTypedName(request.nextName)
    if (!closing.isInDoubt) closing.reset()
    setIsAsking(true)
  }

  function confirm() {
    if (isClosing || isClosingSeason(queryClient, slug)) return
    closing.mutate(
      { nextName: name },
      {
        onSuccess: leadToRanking,
        onError: (refusal) => {
          const refusedName = fieldErrorsOf(refusal).nextName
          if (refusedName) {
            setNameError(refusedName)
            setIsAsking(false)
          } else if (isTakingQuestionAway(refusal)) {
            toast.error(errorText(refusal))
            setIsAsking(false)
          }
        },
      }
    )
  }

  function leadToRanking() {
    const ranking = tabPath(slug, "ranking")
    if (isPreviousScreen(ranking)) navigation.back()
    else navigation.replace(ranking)
  }

  return (
    <ClosingFrame
      slug={slug}
      season={season}
      footer={
        <ActionBar>
          <BlockedReason reason={blockedReason} className="text-center">
            {(blockedById) => (
              <SaveButton type="submit" form={formId} isSaving={isClosing} blockedById={blockedById}>
                Encerrar a temporada
              </SaveButton>
            )}
          </BlockedReason>
        </ActionBar>
      }
    >
      <div className="flex flex-col gap-6">
        {preview.error ? <StaleNotice isRetrying={preview.isFetching} onRetry={retry} /> : null}
        <SeasonSummary {...preview.data} />
        <MovingSessions {...preview.data} />
        <form id={formId} noValidate onSubmit={ask}>
          <Panel>
            <TextField
              ref={nameRef}
              label="Nome da próxima temporada"
              value={name}
              error={nameError}
              onChange={(text) => {
                setTypedName(text)
                setNameError(undefined)
              }}
            />
          </Panel>
        </form>
      </div>
      <CloseSeasonDialog
        isOpen={isAsking}
        onDismiss={() => setIsAsking(false)}
        finalFocus={() => (nameError ? nameRef.current : null)}
        seasonName={season.name}
        nextName={name}
        movingSessions={movingSessions}
        blockedReason={blockedReason}
        isClosing={isClosing}
        error={closing.error}
        isInDoubt={closing.isInDoubt}
        onConfirm={confirm}
      />
    </ClosingFrame>
  )
}

/** Refused for how the season, or the role, is now, which the screen itself tells once it is read again. */
function isTakingQuestionAway(error: Error): boolean {
  return seasonClosingBlockSchema.safeParse(codeOf(error)).success || (error instanceof ApiError && error.status === 403)
}

type ClosingFrameProps = { slug: string; season?: OpenSeason; footer?: ReactNode; children: ReactNode }

function ClosingFrame({ slug, season, footer, children }: ClosingFrameProps) {
  return (
    <DetailScreen
      title={TITLE}
      subtitle={season && seasonTitle(season.name)}
      parentPath={tabPath(slug, "ranking")}
      footer={footer}
    >
      {children}
    </DetailScreen>
  )
}

function LeadToRanking({ slug, title }: { slug: string; title: string }) {
  return (
    <EmptyScreen
      title={title}
      action={
        <Link href={tabPath(slug, "ranking")} replace className={buttonVariants()}>
          Ver o ranking
        </Link>
      }
    />
  )
}

function MovingSessions({ movingSessions }: Pick<SeasonClosingPreview, "movingSessions">) {
  const text = movingSessionsText(movingSessions)
  if (!text) return null
  return (
    <Alert role="note">
      <Icon path={iconPath("info")} />
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  )
}

function ClosingLoading() {
  return (
    <div role="status" aria-label="Carregando o resumo" className="flex flex-col gap-6">
      <Skeleton className="h-38 rounded-2xl" />
      <Skeleton className="h-20 rounded-xl" />
      <Skeleton className="h-28 rounded-xl" />
    </div>
  )
}
