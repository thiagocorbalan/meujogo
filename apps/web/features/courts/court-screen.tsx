"use client"

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react"
import { flushSync } from "react-dom"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import type { CreateVenueRequest, GroupSummary, UpdateVenueRequest, Venue } from "@meujogo/shared"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { Icon } from "@meujogo/ui/components/icon"
import { Alert, AlertDescription, AlertTitle } from "@meujogo/ui/components/ui/alert"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { fieldErrorsOf, mayHaveBeenWritten } from "../../lib/api-client"
import { useAccess } from "../access/access-query"
import { SaveButton } from "../forms/save-button"
import { DetailScreen } from "../group-shell/detail-screen"
import { EmptyScreen } from "../group-shell/empty-screen"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { isPreviousScreen } from "../group-shell/screen-history"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { CourtDetails } from "./court-details"
import {
  changesTo,
  differencesFrom,
  fieldsOf,
  parseNew,
  realEdits,
  type CourtEdits,
  type CourtErrors,
} from "./court-draft"
import { CourtForm } from "./court-form"
import { CourtMenu } from "./court-menu"
import { courtName, courtsScreenPath } from "./court-names"
import {
  courtsQuery,
  createCourt,
  forgetCourt,
  isSavingCourts,
  listCourts,
  makeCourtDefault,
  storeCourt,
  unarchiveCourt,
  updateCourt,
  useCourtsMutation,
  useIsSavingCourts,
} from "./court-queries"
import { SaveFailure } from "./save-failure"

/** An existing court: a form for who manages the group, and the same data to read for the others. */
export function CourtScreen() {
  const { id } = useParams<{ id: string }>()
  const { group } = useCurrentGroup()

  return group ? <CourtEditor key={id} group={group} id={id} /> : null
}

export function NewCourtScreen() {
  const { group } = useCurrentGroup()

  return group ? <CourtEditor group={group} id={null} /> : null
}

type Saving = {
  /** Without a court, the request creates one. */
  court: Venue | null
  request: CreateVenueRequest | UpdateVenueRequest
  shouldBeDefault: boolean
}

function CourtEditor({ group: { slug, role }, id }: { group: GroupSummary; id: string | null }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { reload: reloadAccess } = useAccess()
  const { data: courts, error: loadError, refetch } = useQuery(courtsQuery(slug))
  const formId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const { court, keep } = useCourt(courts, id)
  const [edits, setEdits] = useState<CourtEdits>({})
  const [wantsDefault, setWantsDefault] = useState(false)
  const [errors, setErrors] = useState<CourtErrors>({})
  const [wasPartlySaved, setWasPartlySaved] = useState(false)
  const [isLeaving, setIsLeaving] = useState(false)
  const creation = useCreation(slug)
  const save = useCourtsMutation(slug, write)
  const unarchiving = useCourtsMutation(slug, async (archived: Venue) =>
    storeCourt(queryClient, slug, await unarchiveCourt(slug, archived.id))
  )
  const isSaving = useIsSavingCourts(slug) || isLeaving

  const canManage = isAdminRole(role)
  const listPath = courtsScreenPath(slug)
  const isMissing = court !== null && courts?.every((other) => other.id !== court.id)
  const isFirst = court === null && courts?.every(({ isDefault }) => !isDefault) === true
  const isDefaultLocked = court?.isDefault || isFirst
  const isDefault = !court?.isArchived && (isDefaultLocked || wantsDefault)
  const hasEdits = Object.keys(realEdits(court, edits)).length > 0 || (wantsDefault && !isDefaultLocked)
  const isUnsure = court === null && save.error !== null && mayHaveBeenWritten(save.error)
  // Losing the role, or the court, does not take away what was typed.
  const isEditing = canManage || hasEdits

  async function write({ court: known, request, shouldBeDefault }: Saving): Promise<void> {
    let current = known ?? (await creation.findLost())
    // Before anything else can fail, or the next try would create it again.
    if (current && !known) await keep(current)

    const missing = current ? differencesFrom(current, request) : request
    if (Object.keys(missing).length > 0) {
      current = current
        ? await updateCourt(slug, current.id, missing)
        : await creation.create(request as CreateVenueRequest, courts ?? [])
      await keep(current)
      setWasPartlySaved(true)
    }
    setEdits({})
    if (!current || current.isDefault || !shouldBeDefault) return
    await storeCourt(queryClient, slug, await makeCourtDefault(slug, current.id))
  }

  function edit(change: CourtEdits) {
    setEdits((current) => ({ ...current, ...change }))
    setErrors((current) => withoutFields(current, Object.keys(change)))
  }

  function showErrors(found: CourtErrors) {
    flushSync(() => setErrors(found))
    formRef.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"], [data-slot="vest-set-editor"][data-invalid]')
      ?.focus()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (isLeaving || isSavingCourts(queryClient, slug)) return
    const { values, errors: found } = court ? changesTo(court, edits) : parseNew({ ...fieldsOf(court), ...edits })
    if (!values) {
      showErrors(found)
      return
    }
    setErrors({})
    setWasPartlySaved(false)
    if (court && !hasEdits) {
      leave()
      return
    }
    save.mutate(
      { court, request: values, shouldBeDefault: isDefault },
      {
        onSuccess: () => {
          leave()
          toast.success("Quadra salva.")
        },
        onError: (error) => showErrors(fieldErrorsOf(error)),
      }
    )
  }

  /** Leaves a single list in the history. */
  function leave() {
    setIsLeaving(true)
    if (isPreviousScreen(listPath)) router.back()
    else router.replace(listPath)
  }

  function finishDeletion(deleted: Venue) {
    leave()
    forgetCourt(queryClient, slug, deleted.id)
    toast.success("Quadra excluída.")
  }

  function unarchive(archived: Venue) {
    unarchiving.mutate(archived, {
      onSuccess: () => {
        toast.success("Quadra desarquivada.")
        // The button goes away with the notice, and the browser would drop the keyboard with it.
        document.querySelector("h1")?.focus({ preventScroll: true })
      },
    })
  }

  function retry() {
    reloadAccess()
    void refetch()
  }

  const isRefused = id === null && !isEditing
  const isGone = !isRefused && courts !== undefined && !isLeaving && !hasEdits && (isMissing || (id !== null && !court))
  const isReady = !isRefused && !isGone && (court !== null || (id === null && courts !== undefined))
  const hasForm = isReady && isEditing
  const hasFieldErrors = Object.keys(errors).some((path) => /^(name|address|mapsUrl|vestSet)(\.|$)/.test(path))

  let content: ReactNode
  if (isRefused) content = <Dead title="Só quem é admin adiciona quadras." listPath={listPath} />
  else if (isGone) content = <Dead title="Não encontramos essa quadra." listPath={listPath} />
  else if (!isReady) content = loadError ? <LoadError onRetry={retry} /> : <CourtLoading />
  else {
    content = (
      <div className="flex flex-col gap-6">
        {court?.isArchived ? (
          <ArchivedNotice>
            {canManage ? (
              <>
                {unarchiving.error ? <SaveFailure error={unarchiving.error} /> : null}
                <SaveButton
                  variant="secondary"
                  isSaving={unarchiving.isPending}
                  disabled={isSaving}
                  onClick={() => unarchive(court)}
                >
                  Desarquivar
                </SaveButton>
              </>
            ) : null}
          </ArchivedNotice>
        ) : null}
        {hasForm ? (
          <CourtForm
            id={formId}
            ref={formRef}
            fields={{ ...fieldsOf(court), ...edits }}
            errors={errors}
            onEdit={edit}
            defaultSwitch={
              court?.isArchived
                ? undefined
                : {
                    isOn: isDefault,
                    lockedText: isDefaultLocked ? "Para trocar, marque outra quadra como padrão." : null,
                    onChange: setWantsDefault,
                  }
            }
            isSaving={isSaving}
            onSubmit={submit}
          />
        ) : court ? (
          <CourtDetails court={court} />
        ) : null}
      </div>
    )
  }

  return (
    <DetailScreen
      title={id === null ? "Nova quadra" : court ? courtName(court) : "Quadra"}
      parentPath={listPath}
      action={
        id !== null && court && isReady && canManage ? (
          <CourtMenu slug={slug} court={court} onDeleted={() => finishDeletion(court)} />
        ) : undefined
      }
      footer={
        hasForm ? (
          <ActionBar>
            {!canManage ? (
              <ErrorMessage>Você não é mais admin. O que você escreveu continua aqui, mas só um admin pode salvar.</ErrorMessage>
            ) : isUnsure ? (
              <ErrorMessage>
                Não deu para confirmar se a quadra entrou. Confira a lista antes de tentar de novo.
              </ErrorMessage>
            ) : save.error && (wasPartlySaved || !hasFieldErrors) ? (
              <SaveFailure
                error={save.error}
                context={wasPartlySaved ? "A quadra foi salva, mas não virou a padrão." : undefined}
              />
            ) : null}
            {canManage && isUnsure ? (
              <Link
                href={listPath}
                onNavigate={(event) => {
                  event.preventDefault()
                  leave()
                }}
                className={buttonVariants({ variant: "secondary" })}
              >
                Ver a lista
              </Link>
            ) : null}
            <SaveButton type="submit" form={formId} isSaving={save.isPending || isLeaving} disabled={isSaving || !canManage}>
              Salvar
            </SaveButton>
          </ActionBar>
        ) : undefined
      }
    >
      {content}
    </DetailScreen>
  )
}

/**
 * The court on the screen: the one of the address or, on the screen of a new one, the one it created.
 * It outlives the list, so that a court somebody else deleted does not take the form with it.
 */
function useCourt(courts: Venue[] | undefined, id: string | null) {
  const { slug } = useParams<{ slug: string }>()
  const queryClient = useQueryClient()
  const [last, setLast] = useState<Venue | null>(null)
  const live = courts?.find((court) => court.id === (id ?? last?.id))
  if (live && live !== last) setLast(live)

  async function keep(saved: Venue) {
    await storeCourt(queryClient, slug, saved)
    setLast(saved)
  }

  return { court: live ?? last, keep }
}

/** Creates a court, and recognizes the one whose answer was lost instead of creating it twice. */
function useCreation(slug: string) {
  const lost = useRef<{ request: CreateVenueRequest; knownIds: ReadonlySet<string> } | null>(null)

  async function findLost(): Promise<Venue | null> {
    if (!lost.current) return null
    const { request, knownIds } = lost.current
    const courts = await listCourts(slug)
    lost.current = null
    const isTheLostOne = (court: Venue) => Object.keys(differencesFrom(court, request)).length === 0
    return courts.find((court) => !knownIds.has(court.id) && isTheLostOne(court)) ?? null
  }

  async function create(request: CreateVenueRequest, known: readonly Venue[]): Promise<Venue> {
    try {
      return await createCourt(slug, request)
    } catch (error) {
      if (error instanceof Error && mayHaveBeenWritten(error)) {
        lost.current = { request, knownIds: new Set(known.map(({ id }) => id)) }
      }
      throw error
    }
  }

  return { findLost, create }
}

function ArchivedNotice({ children }: { children: ReactNode }) {
  return (
    <Alert role="status">
      <Icon path={iconPath("info")} />
      <AlertTitle>Quadra arquivada</AlertTitle>
      <AlertDescription className="flex flex-col gap-3">Ela saiu da lista e o histórico fica.{children}</AlertDescription>
    </Alert>
  )
}

function Dead({ title, listPath }: { title: string; listPath: string }) {
  return (
    <EmptyScreen
      title={title}
      action={
        <Link href={listPath} className={buttonVariants()}>
          Ver quadras
        </Link>
      }
    />
  )
}

function CourtLoading() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-5 rounded-xl bg-surface p-4">
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-input rounded-lg" />
        </div>
      ))}
    </div>
  )
}

function withoutFields(errors: CourtErrors, fields: readonly string[]): CourtErrors {
  return Object.fromEntries(Object.entries(errors).filter(([path]) => !fields.includes(path.split(".")[0] ?? "")))
}
