import { useRef, useState, type FormEvent } from "react"
import { flushSync } from "react-dom"
import { useRouter } from "next/navigation"
import type { CreateSessionRequest } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQueryClient } from "@tanstack/react-query"
import {
  parseNewSession,
  refusedFields,
  sameDayStart,
  type NewSessionDraft,
  type NewSessionErrors,
} from "./new-session-draft"
import type { SameDayQuestion } from "./same-day-dialog"
import { sessionPath } from "./session-paths"
import { isSavingSession, useCreateSession } from "./session-queries"

type NewSessionOptions = {
  slug: string
  /** Of the account that fills the form. */
  accountId: string
  /** What fills the form until the person changes it. */
  defaults: NewSessionDraft
  /** There is a game in progress. */
  isBlocked: boolean
}

export function useNewSession({ slug, accountId, defaults, isBlocked }: NewSessionOptions) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const formRef = useRef<HTMLFormElement>(null)
  const [edits, setEdits] = useState<Partial<NewSessionDraft>>({})
  const [errors, setErrors] = useState<NewSessionErrors>({})
  const [question, setQuestion] = useState<SameDayQuestion | null>(null)
  const [isAsking, setIsAsking] = useState(false)
  const [isLeaving, setIsLeaving] = useState(false)
  const creation = useCreateSession(slug, accountId)

  const draft = { ...defaults, ...edits }
  const isLocked = isBlocked && !isLeaving
  const isExplained = isLocked || Object.keys(errors).length > 0 || sameDayStart(creation.error) !== null

  function edit(change: Partial<NewSessionDraft>) {
    setEdits((latest) => ({ ...latest, ...change }))
    setErrors({})
    if (creation.error) creation.reset()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    // The defaults can be read again after a refusal, and what was sent must not change under the answer.
    setEdits(draft)
    const { request, errors: found } = parseNewSession(draft)
    if (request) send(request)
    else showErrors(found)
  }

  function send(request: CreateSessionRequest) {
    if (isLocked || isLeaving || isSavingSession(queryClient, slug)) return
    setErrors({})
    creation.mutate(request, {
      onSuccess: ({ id }) => {
        setIsLeaving(true)
        toast.success("Jogo marcado. Agora é a turma confirmar.")
        router.replace(sessionPath(slug, id))
      },
      onError: (error) => {
        const existingStart = sameDayStart(error)
        if (existingStart) ask({ existingStart, request })
        else showErrors(refusedFields(error))
      },
    })
  }

  function ask(next: SameDayQuestion) {
    setQuestion(next)
    setIsAsking(true)
  }

  function confirm() {
    setIsAsking(false)
    if (question) send({ ...question.request, confirmSameDay: true })
  }

  function showErrors(found: NewSessionErrors) {
    flushSync(() => setErrors(found))
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }

  return {
    formRef,
    draft,
    errors,
    edit,
    submit,
    isLocked,
    isSaving: creation.isPending || isLeaving,
    /** Why it failed, when nothing else on the screen says it. */
    failure: isExplained ? null : creation.error,
    sameDay: { question, isAsking, confirm, giveUp: () => setIsAsking(false) },
  }
}
