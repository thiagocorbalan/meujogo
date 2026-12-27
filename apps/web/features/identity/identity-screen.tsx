"use client"

import { useId, useRef, useState, type FormEvent } from "react"
import { flushSync } from "react-dom"
import { lowContrastErrorSchema, type GroupSummary } from "@meujogo/shared"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { ColorPicker } from "@meujogo/ui/components/mj/color-picker"
import { EmblemUpload } from "@meujogo/ui/components/mj/emblem-upload"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { IdentityPreview } from "@meujogo/ui/components/mj/identity-preview"
import { TextField } from "@meujogo/ui/components/mj/text-field"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { ApiError, fieldErrorsOf } from "../../lib/api-client"
import { accessQuery } from "../access/access-query"
import { SaveFailure } from "../courts/save-failure"
import { LeaveDialog } from "../forms/leave-dialog"
import { Panel } from "../forms/panel"
import { SaveButton } from "../forms/save-button"
import { crestColors } from "../group-shell/crest-colors"
import { DetailScreen } from "../group-shell/detail-screen"
import { isAdminRole } from "../group-shell/roles"
import { tabPath } from "../group-shell/tabs"
import { useCurrentGroup } from "../group-shell/use-current-group"
import { useLeaveGuard } from "../navigation/use-leave-guard"
import { ACCENT_PALETTE } from "./accent-palette"
import {
  changesOf,
  fadedColor,
  parseChanges,
  toColor,
  toSlug,
  type IdentityErrors,
  type IdentityField,
  type IdentityTexts,
} from "./identity-draft"
import { IdentityDetails } from "./identity-details"
import { EmblemNotSavedError, isSavingIdentity, useSaveIdentity } from "./identity-queries"

const ADDRESS_START = "meujogo.app/g/"

export function IdentityScreen() {
  const { group, currentSlug, signedIn } = useCurrentGroup()

  return group && signedIn ? (
    <GroupIdentity key={group.slug} group={group} currentSlug={currentSlug} email={signedIn.account.email} />
  ) : null
}

type GroupIdentityProps = {
  group: GroupSummary
  /** Another one than `group.slug`, which is the one of the address, once the group leaves it. */
  currentSlug: string
  email: string
}

function GroupIdentity({ group, currentSlug, email }: GroupIdentityProps) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const formId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const [edits, setEdits] = useState<Partial<IdentityTexts>>({})
  const [emblem, setEmblem] = useState<File | null>(null)
  const [errors, setErrors] = useState<IdentityErrors>({})
  const [isLeaving, setIsLeaving] = useState(false)
  const save = useSaveIdentity({ group, email, onDetailsSaved: () => setEdits({}) })

  const saved: IdentityTexts = { name: group.name, slug: currentSlug, accentColor: group.accentColor ?? "" }
  const texts = { ...saved, ...edits }
  const changes = changesOf(saved, edits)
  const hasNewDetails = Object.keys(changes).length > 0
  const isChanged = hasNewDetails || emblem !== null
  const canManage = isAdminRole(group.role)
  const isLocked = save.isPending || isLeaving
  const faded = changes.accentColor === undefined ? null : fadedColor(changes.accentColor)
  const guard = useLeaveGuard(isChanged && !isLeaving)

  const shown = {
    name: texts.name.trim() || saved.name,
    address: ADDRESS_START + (toSlug(texts.slug) || saved.slug),
    colors: crestColors(toColor(texts.accentColor) ?? group.accentColor),
  }

  function edit(field: IdentityField, text: string) {
    setEdits((current) => ({ ...current, [field]: text }))
    setErrors((current) => ({ ...current, [field]: undefined }))
    if (save.error) save.reset()
  }

  function chooseEmblem(file: File) {
    setEmblem(file)
    if (save.error) save.reset()
  }

  /** Once the person is done with a field, it shows what will be saved. */
  function check(field: "name" | "slug") {
    if (edits[field] === undefined) return
    if (field === "slug") setEdits((current) => ({ ...current, slug: toSlug(texts.slug) }))
    const text = changes[field]
    const error = text === undefined ? undefined : parseChanges({ [field]: text }).errors?.[field]
    if (error) setErrors((current) => ({ ...current, [field]: error }))
  }

  function showErrors(found: IdentityErrors) {
    flushSync(() => setErrors(found))
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!isChanged || !canManage || isLeaving || isSavingIdentity(queryClient, group.id)) return
    const { request, errors: found } = hasNewDetails ? parseChanges(changes) : { request: null, errors: null }
    if (found) {
      save.reset()
      showErrors(found)
      return
    }
    setErrors({})
    save.mutate({ changes: request, emblem }, { onSuccess: finish, onError: (error) => showErrors(fieldErrorsOf(error)) })
  }

  function finish() {
    setEmblem(null)
    toast.success("Identidade salva.")
    // The ones of this drawing are from before the save.
    const access = queryClient.getQueryData(accessQuery.queryKey)
    const groups = access?.status === "signed_in" ? access.groups : []
    const latestSlug = groups.find(({ id }) => id === group.id)?.slug ?? group.slug
    if (latestSlug === group.slug) {
      // The button goes away with the action bar, and the browser would drop the keyboard with it.
      document.querySelector("h1")?.focus({ preventScroll: true })
      return
    }
    setIsLeaving(true)
    guard.release()
    router.replace(`${tabPath(latestSlug, "group")}/identity`)
  }

  const hasFieldErrors = Object.values(errors).some(Boolean)

  return (
    <DetailScreen
      title="Identidade"
      parentPath={tabPath(group.slug, "group")}
      onLeave={guard.onLeave}
      footer={
        isChanged || isLeaving ? (
          <ActionBar>
            {save.error && !hasFieldErrors ? <IdentitySaveFailure error={save.error} /> : null}
            {!canManage ? (
              <ErrorMessage>
                Você não é mais admin. O que você mudou continua aqui, mas só um admin pode salvar.
              </ErrorMessage>
            ) : null}
            <SaveButton type="submit" form={formId} isSaving={isLocked} disabled={!canManage}>
              Salvar
            </SaveButton>
          </ActionBar>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-6">
        {/* Losing the role does not take away what was typed. */}
        {canManage || isChanged ? (
          // The margins keep the field that takes the focus clear of the header and of the action bar.
          <form ref={formRef} id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4 **:scroll-my-24">
            <Panel>
              <TextField
                label="Nome do grupo"
                aria-required="true"
                value={texts.name}
                onChange={(name) => edit("name", name)}
                onBlur={() => check("name")}
                error={errors.name}
                readOnly={isLocked}
              />
              <TextField
                label="Endereço do grupo"
                leading={ADDRESS_START}
                aria-required="true"
                autoCapitalize="none"
                spellCheck={false}
                value={texts.slug}
                onChange={(slug) => edit("slug", slug)}
                onBlur={() => check("slug")}
                error={errors.slug}
                readOnly={isLocked}
              />
              <EmblemUpload
                label="Emblema"
                name={shown.name}
                {...shown.colors}
                currentUrl={group.emblemUrl}
                file={emblem}
                onFileChange={chooseEmblem}
                disabled={isLocked}
              />
            </Panel>
            <Panel>
              <ColorPicker
                label="Cor de destaque"
                swatch="dot"
                palette={ACCENT_PALETTE}
                value={texts.accentColor}
                onChange={(color) => (isLocked ? undefined : edit("accentColor", color))}
                error={faded?.error ?? errors.accentColor}
                suggestion={faded?.suggestion ?? suggestionOf(save.error)}
              />
            </Panel>
          </form>
        ) : (
          <IdentityDetails group={group} address={shown.address} />
        )}
        <IdentityPreview
          name={shown.name}
          emblem={emblem ?? group.emblemUrl}
          {...shown.colors}
          address={shown.address}
        />
      </div>
      <LeaveDialog open={guard.isAsking} onStay={guard.stay} onLeave={guard.leave} />
    </DetailScreen>
  )
}

function IdentitySaveFailure({ error }: { error: Error }) {
  if (!(error instanceof EmblemNotSavedError)) return <SaveFailure error={error} />
  return (
    <SaveFailure
      error={error.cause}
      context={error.wereDetailsSaved ? "O resto foi salvo, mas o emblema não subiu." : "O emblema não subiu."}
    />
  )
}

/** The color the API suggests when only it refuses the chosen one. */
function suggestionOf(error: Error | null): string | undefined {
  if (!(error instanceof ApiError)) return undefined
  return lowContrastErrorSchema.shape.details.safeParse(error.details).data?.suggestedColor
}
