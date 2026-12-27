"use client"

import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from "react"
import { flushSync } from "react-dom"
import type { GroupSummary } from "@meujogo/shared"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { DetailHeader } from "@meujogo/ui/components/mj/header"
import { Progress } from "@meujogo/ui/components/ui/progress"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ApiError, fieldErrorsOf, isSessionOver } from "../../lib/api-client"
import { useAccess } from "../access/access-query"
import type { CourtEdits } from "../courts/court-draft"
import { SaveFailure } from "../courts/save-failure"
import { SaveButton } from "../forms/save-button"
import { LoadError } from "../group-shell/load-error"
import { meQuery } from "./group-creation"
import { groupLimitQuery } from "./group-limit"
import { GroupLimitBlock } from "./group-limit-block"
import {
  answersOf,
  errorsOf,
  firstMissingStep,
  INITIAL_ANSWERS,
  LAST_STEP,
  stepOfError,
  STEPS,
  withoutErrorsOf,
  type GroupAnswers,
  type GroupErrors,
} from "./group-draft"
import { CourtStep, FormatStep, GoalkeeperStep, NameStep } from "./new-group-steps"
import { useFlowSteps } from "./use-flow-steps"
import { useGroupCreation } from "./use-group-creation"

export function NewGroupScreen() {
  const { access } = useAccess()

  return access.status === "signed_in" ? <NewGroupFlow email={access.account.email} groups={access.groups} /> : null
}

function NewGroupFlow({ email, groups }: { email: string; groups: readonly GroupSummary[] }) {
  const formId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const queryClient = useQueryClient()
  const limit = useQuery(groupLimitQuery)
  const canCreate = limit.data?.canCreate ?? false
  const me = useQuery(meQuery)
  // Decided once, so that the question does not go away in the middle of the flow.
  const [asksAccountName, setAsksAccountName] = useState<boolean | null>(null)
  const [answers, setAnswers] = useState<GroupAnswers>(INITIAL_ANSWERS)
  /** The answers of each step as they were when the person went on from it. */
  const [settled, setSettled] = useState<Partial<GroupAnswers>>({})
  const [errors, setErrors] = useState<GroupErrors>({})

  if (me.data && asksAccountName === null) setAsksAccountName(me.data.name === null)

  const flow = useFlowSteps({
    missingStep: canCreate ? firstMissingStep(answers, asksAccountName ?? true) : 1,
    onPass: (steps) => setSettled({ ...settled, ...answersOf(steps, answers) }),
  })
  const { step } = flow
  const creation = useGroupCreation({
    email,
    groups,
    onCreated: ({ slug }) => flow.leaveTo(`/g/${slug}/manage/players/new?batch`),
    onRefused: showRefusal,
  })
  const isLocked = creation.isPending || flow.isLeaving

  const shownStep = useRef(step)
  const showStep = useEffectEvent(() => {
    creation.dismissFailure()
    window.scrollTo(0, 0)
    if (!focusError()) (titleRef.current ?? document.querySelector("h1"))?.focus()
  })
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    showStep()
  }, [step])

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
    creation.dismissFailure()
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

  const isBusy = () => creation.isCreating() || flow.hasJustMoved()

  function submit(event: FormEvent) {
    event.preventDefault()
    if (isBusy()) return
    const found = errorsOf(step, answers, asksAccountName ?? true)
    flushSync(() => setErrors(found))
    if (focusError()) return
    if (step === LAST_STEP) creation.create("answered", answers, asksAccountName ?? true)
    else flow.goForward()
  }

  function skip() {
    if (!isBusy()) creation.create("skipped", settled, asksAccountName ?? true)
  }

  function goBack() {
    if (!isBusy()) flow.goBack()
  }

  function showRefusal(error: Error): boolean {
    if (error instanceof ApiError && error.code === "group_limit_reached") {
      void queryClient.resetQueries({ queryKey: groupLimitQuery.queryKey })
      return true
    }
    if (error instanceof ApiError && error.code === "account_name_required" && !asksAccountName) {
      flow.holdTaps()
      setErrors(errorsOf(1, answers, true))
      // The first step has an answer missing now, so the screen goes back to it.
      setAsksAccountName(true)
      return true
    }
    const found = Object.fromEntries(Object.entries(fieldErrorsOf(error)).filter(([path]) => stepOfError(path) !== null))
    const target = STEPS.find((candidate) => Object.keys(found).some((path) => stepOfError(path) === candidate))
    if (target === undefined) return false
    flushSync(() => setErrors(found))
    if (!flow.goTo(target)) focusError()
    return true
  }

  function readAgain() {
    if (limit.isError) void limit.refetch()
    if (me.isError) void me.refetch()
  }

  const isReady = canCreate && asksAccountName !== null
  const stepProps = { answers, errors, isLocked, titleRef }
  const progressText = `Passo ${String(step)} de ${String(STEPS.length)}`

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-2xl flex-col">
      <DetailHeader
        title="Novo grupo"
        subtitle={canCreate ? progressText : undefined}
        onBack={goBack}
        className="sticky top-0 z-30 shrink-0"
      />
      <main className="flex flex-1 flex-col gap-6 px-4 py-6">
        {canCreate ? (
          <Progress aria-label="Progresso" value={step} max={STEPS.length} getAriaValueText={() => progressText} />
        ) : null}
        {limit.data && !canCreate ? (
          <GroupLimitBlock email={email} groups={groups} onWaitlist={limit.data.onWaitlist} />
        ) : !isReady ? (
          limit.isError || me.isError ? (
            <LoadError onRetry={readAgain} />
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
      {isReady ? (
        <ActionBar>
          {isSessionOver(creation.error) ? <SaveFailure error={creation.error} /> : null}
          <SaveButton type="submit" form={formId} isSaving={isLocked && creation.kind === "answered"} disabled={isLocked}>
            {step === LAST_STEP ? "Criar grupo" : "Continuar"}
          </SaveButton>
          {step > 1 ? (
            <SaveButton
              variant="ghost"
              isSaving={isLocked && creation.kind === "skipped"}
              disabled={isLocked}
              onClick={skip}
            >
              Pular
            </SaveButton>
          ) : null}
        </ActionBar>
      ) : null}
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
