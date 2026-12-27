"use client"

import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from "react"
import { flushSync } from "react-dom"
import { useRouter, useSearchParams } from "next/navigation"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { DetailHeader } from "@meujogo/ui/components/mj/header"
import { Progress } from "@meujogo/ui/components/ui/progress"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQuery } from "@tanstack/react-query"
import { ApiError, errorText, fieldErrorsOf } from "../../lib/api-client"
import { useAccess } from "../access/access-query"
import type { CourtEdits } from "../courts/court-draft"
import { SaveFailure } from "../courts/save-failure"
import { SaveButton } from "../forms/save-button"
import { LoadError } from "../group-shell/load-error"
import { hasPreviousScreen } from "../group-shell/screen-history"
import { countEntriesBehind, rewind } from "./flow-history"
import { meQuery, useGroupCreation } from "./group-creation"
import {
  answersOf,
  errorsOf,
  firstMissingStep,
  INITIAL_ANSWERS,
  readStep,
  stepOfError,
  STEPS,
  toRequest,
  withoutErrorsOf,
  type GroupAnswers,
  type GroupErrors,
  type Step,
} from "./group-draft"
import { CourtStep, FormatStep, GoalkeeperStep, NameStep } from "./new-group-steps"

const FLOW_PATH = "/new-group"
const LAST_STEP = 4
/** A second tap of the same gesture would land on a button of the next step. */
const DOUBLE_TAP_MS = 400

type CreationKind = "answered" | "skipped"

export function NewGroupScreen() {
  const { access } = useAccess()

  return access.status === "signed_in" ? <NewGroupFlow email={access.account.email} /> : null
}

function NewGroupFlow({ email }: { email: string }) {
  const router = useRouter()
  const formId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const { data: me, isError: isMeMissing, refetch } = useQuery(meQuery)
  // Decided once, so that the question does not go away in the middle of the flow.
  const [asksAccountName, setAsksAccountName] = useState<boolean | null>(null)
  const [answers, setAnswers] = useState<GroupAnswers>(INITIAL_ANSWERS)
  /** The answers of each step as they were when the person went on from it. */
  const [settled, setSettled] = useState<Partial<GroupAnswers>>({})
  const [errors, setErrors] = useState<GroupErrors>({})
  const [requestId] = useState(() => crypto.randomUUID())
  const [kind, setKind] = useState<CreationKind>("answered")
  const [isLeaving, setIsLeaving] = useState(false)
  const creation = useGroupCreation(email)
  // Read at the moment of a tap, because a second one can come before the screen is drawn again.
  const isCreating = useRef(false)
  const movedAt = useRef(0)
  const failureToast = useRef<string | number | null>(null)

  if (me && asksAccountName === null) setAsksAccountName(me.name === null)

  const addressStep = readStep(useSearchParams().get("step"))
  const reachableStep = Math.min(addressStep ?? 1, firstMissingStep(answers, asksAccountName ?? true)) as Step
  const [lastStep, setLastStep] = useState(reachableStep)
  // On the way out the history goes back over the steps, and the screen stays as it was.
  const step = isLeaving ? lastStep : reachableStep
  if (step !== lastStep) {
    setLastStep(step)
    const passed = STEPS.filter((candidate) => candidate >= lastStep && candidate < step)
    setSettled({ ...settled, ...answersOf(passed, answers) })
  }
  const isLocked = creation.isPending || isLeaving

  const isOpen = useRef(false)
  useEffect(() => {
    if (isLeaving) return
    keepAddressAt(step, { routedStep: addressStep, hasStepsBehind: isOpen.current })
    isOpen.current = true
  }, [step, addressStep, isLeaving])

  const shownStep = useRef(step)
  const showStep = useEffectEvent(() => {
    dismissFailure()
    window.scrollTo(0, 0)
    if (!focusError()) (titleRef.current ?? document.querySelector("h1"))?.focus()
  })
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    showStep()
  }, [step])

  useEffect(() => dismissFailure, [])

  function dismissFailure() {
    if (failureToast.current !== null) toast.dismiss(failureToast.current)
    failureToast.current = null
  }

  function edit(change: Partial<GroupAnswers>) {
    setAnswers((current) => ({ ...current, ...change }))
    forgetErrors(Object.keys(change))
  }

  function editCourt(change: CourtEdits) {
    setAnswers((current) => ({ ...current, venue: { ...current.venue, ...change } }))
    forgetErrors(["venue", ...Object.keys(change).map((field) => `venue.${field}`)])
  }

  function forgetErrors(fields: readonly string[]) {
    setErrors((current) => withoutErrorsOf(current, fields))
    dismissFailure()
  }

  function checkPlayers(fieldPlayersPerTeam: number | null) {
    setErrors((current) => ({ ...current, ...errorsOf(3, { ...answers, fieldPlayersPerTeam }, false) }))
  }

  function focusError(): boolean {
    const field = formRef.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"], [data-slot="vest-set-editor"][data-invalid], [data-invalid] [role="radio"]'
    )
    field?.focus()
    return field !== null && field !== undefined
  }

  function isBusy(): boolean {
    return isCreating.current || Date.now() - movedAt.current < DOUBLE_TAP_MS
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (isBusy()) return
    const found = errorsOf(step, answers, asksAccountName ?? true)
    flushSync(() => setErrors(found))
    if (focusError()) return
    if (step === LAST_STEP) {
      create("answered", answers)
      return
    }
    movedAt.current = Date.now()
    window.history.pushState(null, "", addressOf(step + 1))
  }

  function goBack() {
    if (isBusy()) return
    movedAt.current = Date.now()
    if (step > 1) {
      window.history.back()
      return
    }
    // After a reload there are steps behind the first one.
    const stepsBehind = countEntriesBehind(FLOW_PATH, 0)
    if (hasPreviousScreen() && window.navigation.currentEntry?.index !== stepsBehind) window.history.go(-stepsBehind - 1)
    else rewind(stepsBehind, () => router.replace("/"))
  }

  function create(chosenKind: CreationKind, source: Partial<GroupAnswers>) {
    if (isCreating.current) return
    isCreating.current = true
    dismissFailure()
    setKind(chosenKind)
    creation.mutate(
      {
        accountName: asksAccountName ? (source.accountName ?? null) : null,
        request: toRequest(source, requestId),
      },
      {
        onSuccess: ({ slug, name }) => {
          setIsLeaving(true)
          toast.success(
            chosenKind === "skipped"
              ? "Criamos com o padrão. Você ajusta tudo em Configuração."
              : `${name} criado. Agora, quem joga?`
          )
          const stepInAddress = readAddress().step ?? 1
          rewind(countEntriesBehind(FLOW_PATH, stepInAddress - 1), () =>
            router.replace(`/g/${slug}/manage/players/new?batch`)
          )
        },
        onError: (error) => {
          isCreating.current = false
          showFailure(error, () => create(chosenKind, source))
        },
      }
    )
  }

  function showFailure(error: Error, retry: () => void) {
    if (error instanceof ApiError && error.code === "account_name_required" && !asksAccountName) {
      setErrors(errorsOf(1, answers, true))
      // The first step has an answer missing now, so the screen goes back to it.
      movedAt.current = Date.now()
      setAsksAccountName(true)
      return
    }
    const found = Object.fromEntries(Object.entries(fieldErrorsOf(error)).filter(([path]) => stepOfError(path) !== null))
    const target = STEPS.find((candidate) => Object.keys(found).some((path) => stepOfError(path) === candidate))
    if (target !== undefined) {
      flushSync(() => setErrors(found))
      const { step: stepInAddress } = readAddress()
      if (target === (stepInAddress ?? 1)) focusError()
      else {
        movedAt.current = Date.now()
        window.history.go(target - (stepInAddress ?? 1))
      }
      return
    }
    if (isSessionOver(error)) return
    failureToast.current = toast.error(errorText(error), {
      duration: Infinity,
      action: { label: "Tentar de novo", onClick: retry },
    })
  }

  const stepProps = { answers, errors, isLocked, titleRef }
  const progressText = `Passo ${String(step)} de ${String(STEPS.length)}`

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-2xl flex-col">
      <DetailHeader
        title="Novo grupo"
        subtitle={progressText}
        onBack={goBack}
        className="sticky top-0 z-30 shrink-0"
      />
      <main className="flex flex-1 flex-col gap-6 px-4 py-6">
        <Progress aria-label="Progresso" value={step} max={STEPS.length} getAriaValueText={() => progressText} />
        {asksAccountName === null ? (
          isMeMissing ? (
            <LoadError onRetry={() => void refetch()} />
          ) : (
            <FlowLoading />
          )
        ) : (
          // The margins keep the field that takes the focus clear of the header and of the action bar.
          <form ref={formRef} id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4 **:scroll-my-24">
            {step === 1 ? (
              <NameStep {...stepProps} onEdit={edit} asksAccountName={asksAccountName} />
            ) : step === 2 ? (
              <GoalkeeperStep {...stepProps} onEdit={edit} />
            ) : step === 3 ? (
              <FormatStep {...stepProps} onEdit={edit} onPlayersCommit={checkPlayers} />
            ) : (
              <CourtStep {...stepProps} onEdit={editCourt} />
            )}
          </form>
        )}
      </main>
      {asksAccountName === null ? null : (
        <ActionBar>
          {isSessionOver(creation.error) ? <SaveFailure error={creation.error} /> : null}
          <SaveButton type="submit" form={formId} isSaving={isLocked && kind === "answered"} disabled={isLocked}>
            {step === LAST_STEP ? "Criar grupo" : "Continuar"}
          </SaveButton>
          {step > 1 ? (
            <SaveButton
              variant="ghost"
              isSaving={isLocked && kind === "skipped"}
              disabled={isLocked}
              onClick={() => {
                if (!isBusy()) create("skipped", settled)
              }}
            >
              Pular
            </SaveButton>
          ) : null}
        </ActionBar>
      )}
    </div>
  )
}

function FlowLoading() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-2 rounded-xl bg-surface p-4">
      <Skeleton className="h-4 w-44" />
      <Skeleton className="h-input rounded-lg" />
    </div>
  )
}

const addressOf = (step: number) => `?step=${String(step)}`

function readAddress(): { step: Step | null; hasStep: boolean } {
  const value = new URLSearchParams(window.location.search).get("step")
  return { step: readStep(value), hasStep: value !== null }
}

/** Takes the address back to `step` when it asks for one that is invalid or still out of reach. */
function keepAddressAt(
  step: Step,
  { routedStep, hasStepsBehind }: { routedStep: Step | null; hasStepsBehind: boolean }
): void {
  const { step: current, hasStep } = readAddress()
  // The router is still on its way to the address.
  if (current !== routedStep) return
  if (current === step || (!hasStep && step === 1)) return
  if (current !== null && hasStepsBehind) window.history.go(step - current)
  else window.history.replaceState(null, "", addressOf(step))
}

function isSessionOver(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401
}
