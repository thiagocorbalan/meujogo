"use client"

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react"
import { flushSync } from "react-dom"
import type { GroupSummary } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { Alert, AlertDescription } from "@meujogo/ui/components/ui/alert"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ApiError, fieldErrorsOf, mayHaveBeenWritten } from "../../lib/api-client"
import { useAccess } from "../access/access-query"
import { courtsQuery, isSavingCourts, useIsSavingCourts } from "../courts/court-queries"
import { SaveFailure } from "../courts/save-failure"
import { LeaveDialog } from "../forms/leave-dialog"
import { SaveButton } from "../forms/save-button"
import { DetailScreen } from "../group-shell/detail-screen"
import { LoadError } from "../group-shell/load-error"
import { isAdminRole } from "../group-shell/roles"
import { tabPath } from "../group-shell/tabs"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { useLeaveGuard } from "../navigation/use-leave-guard"
import { SettingsDetails } from "./settings-details"
import {
  applyEdit,
  parseChanges,
  rangeError,
  realEdits,
  type NumberSetting,
  type SettingsEdits,
  type SettingsErrors,
} from "./settings-draft"
import { SettingsForm } from "./settings-form"
import { isSavingSettings, settingsQuery, useSaveSettings } from "./settings-queries"

export function SettingsScreen() {
  const { group, signedIn } = useCurrentGroup()

  return group && signedIn ? (
    <GroupSettingsEditor key={group.slug} group={group} accountId={signedIn.account.id} />
  ) : null
}

function GroupSettingsEditor({ group: { slug, role }, accountId }: { group: GroupSummary; accountId: string }) {
  const queryClient = useQueryClient()
  const { reload: reloadAccess } = useAccess()
  const {
    data: settings,
    error: settingsError,
    isFetching: isReading,
    refetch: refetchSettings,
  } = useQuery(settingsQuery(slug))
  const { data: courts, error: courtsError, refetch: refetchCourts } = useQuery(courtsQuery(slug))
  const formId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const [edits, setEdits] = useState<SettingsEdits>({})
  const [errors, setErrors] = useState<SettingsErrors>({})
  const [isLackingVests, setIsLackingVests] = useState(false)
  const save = useSaveSettings(slug, accountId)

  const canManage = isAdminRole(role)
  const changes = settings ? realEdits(settings, edits) : edits
  // Kept, an edit equal to what is saved would come back as a change when the settings move on.
  const settled = Object.keys(edits).filter((field) => !(field in changes))
  if (settled.length > 0) {
    setEdits(changes)
    clearErrors(settled)
  }
  const isChanged = settings !== undefined && Object.keys(changes).length > 0
  const guard = useLeaveGuard(isChanged)
  // What changed is told from what is saved, which can be on its way.
  const isWaiting = useIsSavingCourts(slug) || isReading
  // Losing the role does not take away what was typed.
  const isEditing = canManage || isChanged

  function edit(change: SettingsEdits) {
    if (Object.keys(fieldErrorsOf(save.error)).length > 0) save.reset()
    setEdits((current) => applyEdit(current, change))
    // Whether the vests are enough depends on the two of them.
    const isAboutVests = "maxTeams" in change || "defaultVenueId" in change
    if (isAboutVests) setIsLackingVests(false)
    clearErrors([...Object.keys(change), ...(isAboutVests && isLackingVests ? ["maxTeams"] : [])])
    if (change.changeoverEnabled === false) clearErrors(["changeoverMin"])
  }

  function clearErrors(fields: readonly string[]) {
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([field]) => !fields.includes(field))))
  }

  function checkRange(field: NumberSetting, value: number | null) {
    const error = rangeError(field, value)
    if (error) setErrors((current) => ({ ...current, [field]: error }))
  }

  function showErrors(found: SettingsErrors) {
    flushSync(() => setErrors(found))
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!settings || !isChanged || !canManage || isWaiting || settingsError) return
    if (isSavingSettings(queryClient, slug) || isSavingCourts(queryClient, slug)) return
    const { request, errors: found } = parseChanges(changes)
    setIsLackingVests(false)
    if (!request) {
      save.reset()
      showErrors(found)
      return
    }
    setErrors({})
    save.mutate(request, {
      onSuccess: confirmSaved,
      onError: (error) => {
        setIsLackingVests(error instanceof ApiError && error.code === "not_enough_default_vests")
        showErrors(fieldErrorsOf(error))
        if (mayHaveBeenWritten(error)) void checkIfWritten(changes)
      },
    })
  }

  function confirmSaved() {
    toast.success("Configuração salva. Vale para as sessões criadas daqui para frente.")
    // The button goes away with the action bar, and the browser would drop the keyboard with it.
    document.querySelector("h1")?.focus({ preventScroll: true })
  }

  async function checkIfWritten(sent: SettingsEdits) {
    const { data, isSuccess } = await refetchSettings({ cancelRefetch: false })
    if (!isSuccess || Object.keys(realEdits(data, sent)).length > 0) return
    save.reset()
    confirmSaved()
  }

  function retry() {
    reloadAccess()
    if (settingsError) void refetchSettings()
    if (courtsError) void refetchCourts()
  }

  let content: ReactNode
  if (!settings || !courts) {
    content = settingsError || courtsError ? <LoadError onRetry={retry} /> : <SettingsLoading />
  } else {
    content = (
      <div className="flex flex-col gap-6">
        <Alert role="note">
          <Icon path={iconPath("info")} />
          <AlertDescription>
            As mudanças valem para as sessões criadas daqui para frente. As que já existem continuam como estão.
          </AlertDescription>
        </Alert>
        {isEditing ? (
          <SettingsForm
            id={formId}
            ref={formRef}
            slug={slug}
            fields={{ ...settings, ...changes }}
            initialElo={settings.initialElo}
            courts={courts}
            errors={errors}
            isLackingVests={isLackingVests && errors.maxTeams !== undefined}
            onEdit={edit}
            onNumberCommit={checkRange}
            isSaving={save.isPending}
            onSubmit={submit}
            onLeave={guard.onLeave}
          />
        ) : (
          <SettingsDetails settings={settings} courts={courts} />
        )}
      </div>
    )
  }

  const hasFieldErrors = settings !== undefined && Object.keys(errors).some((field) => field in settings)

  return (
    <DetailScreen
      title="Configuração"
      parentPath={tabPath(slug, "group")}
      onLeave={guard.onLeave}
      footer={
        courts && isChanged ? (
          <ActionBar>
            {settingsError ? (
              <>
                <SaveFailure error={settingsError} context="Não deu para conferir o que já está salvo." />
                <SaveButton variant="secondary" isSaving={isReading} onClick={() => void refetchSettings()}>
                  Tentar de novo
                </SaveButton>
              </>
            ) : save.error && !hasFieldErrors ? (
              <SaveFailure error={save.error} />
            ) : !canManage ? (
              <ErrorMessage>
                Você não é mais admin. O que você mudou continua aqui, mas só um admin pode salvar.
              </ErrorMessage>
            ) : null}
            <SaveButton
              type="submit"
              form={formId}
              isSaving={save.isPending || (isWaiting && !settingsError)}
              disabled={!canManage || settingsError !== null}
              focusableWhenDisabled={canManage}
            >
              Salvar
            </SaveButton>
          </ActionBar>
        ) : undefined
      }
    >
      {content}
      <LeaveDialog open={guard.isAsking} onStay={guard.stay} onLeave={guard.leave} />
    </DetailScreen>
  )
}

function SettingsLoading() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-6">
      <Skeleton className="h-16 rounded-xl" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-5 w-20" />
        <div className="flex flex-col gap-5 rounded-xl bg-surface p-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="flex items-center justify-between gap-3">
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-11 w-40 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
