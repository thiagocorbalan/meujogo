import { useRef, useState, type FormEvent } from "react"
import { flushSync } from "react-dom"
import { lowContrastErrorSchema, type GroupSummary } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { ApiError, fieldErrorsOf } from "../../lib/api-client"
import { accessQuery } from "../access/access-query"
import { crestColors } from "../group-shell/crest-colors"
import { isAdminRole } from "../group-shell/roles"
import { tabPath } from "../group-shell/tabs"
import { useLeaveGuard } from "../navigation/use-leave-guard"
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
import { isSavingIdentity, useSaveIdentity, type EmblemChange } from "./identity-queries"

export type IdentityFormOptions = {
  group: GroupSummary
  /** Another one than `group.slug`, which is the one of the address, once the group leaves it. */
  currentSlug: string
  accountId: string
}

/** What the person changed and has not saved, up to the save and the trade of the address after it. */
export function useIdentityForm({ group, currentSlug, accountId }: IdentityFormOptions) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const formRef = useRef<HTMLFormElement>(null)
  const [edits, setEdits] = useState<Partial<IdentityTexts>>({})
  const [emblem, setEmblem] = useState<EmblemChange>()
  const [errors, setErrors] = useState<IdentityErrors>({})
  const [isLeaving, setIsLeaving] = useState(false)
  const save = useSaveIdentity({ group, accountId, onDetailsSaved: () => setEdits({}) })

  const saved: IdentityTexts = { name: group.name, slug: currentSlug, accentColor: group.accentColor ?? "" }
  const texts = { ...saved, ...edits }
  const changes = changesOf(saved, edits)
  const hasNewDetails = Object.keys(changes).length > 0
  const isChanged = hasNewDetails || (emblem === null ? group.emblemUrl !== null : emblem !== undefined)
  const canManage = isAdminRole(group.role)
  const isLocked = save.isPending || isLeaving
  const faded = changes.accentColor === undefined ? null : fadedColor(changes.accentColor)
  const guard = useLeaveGuard(isChanged && !isLeaving)

  /** What the crest and the preview draw, saved or not. */
  const shown = {
    name: texts.name.trim() || saved.name,
    slug: toSlug(texts.slug) || saved.slug,
    emblem: emblem === undefined ? group.emblemUrl : emblem,
    // A text that is not a color yet leaves the saved one, and no text at all is no color.
    colors: crestColors(texts.accentColor.trim() ? (toColor(texts.accentColor) ?? group.accentColor) : null),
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

  /** Counts on saving. Without a saved one, there is only the one just chosen to forget. */
  function removeEmblem() {
    setEmblem(group.emblemUrl === null ? undefined : null)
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
    setEmblem(undefined)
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

  return {
    formRef,
    texts,
    shown,
    errors: { ...errors, accentColor: faded?.error ?? errors.accentColor },
    suggestedColor: faded?.suggestion ?? suggestionOf(save.error),
    /** A refusal that is not of a field. */
    failure: Object.values(errors).some(Boolean) ? null : save.error,
    guard,
    canManage,
    isChanged,
    isLocked,
    isOpen: isChanged || isLeaving,
    edit,
    chooseEmblem,
    removeEmblem,
    check,
    submit,
  }
}

/** The color the API suggests when only it refuses the chosen one. */
function suggestionOf(error: Error | null): string | undefined {
  if (!(error instanceof ApiError)) return undefined
  return lowContrastErrorSchema.shape.details.safeParse(error.details).data?.suggestedColor
}
