import { useEffect, useRef, useState } from "react"
import type { GroupSummary } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { AccountChangedError } from "../../lib/account-errors"
import { errorText, isSessionOver } from "../../lib/api-client"
import { accessQuery } from "../access/access-query"
import { createGroup, readUnanswered, type Creation, type CreatedGroup } from "./group-creation"
import { toRequest, type GroupAnswers } from "./group-draft"

export type CreationKind = "answered" | "skipped"

type GroupCreationOptions = {
  email: string
  groups: readonly GroupSummary[]
  onCreated: (group: GroupSummary) => void
  /** Returns whether the flow shows the error by itself. */
  onRefused: (error: Error) => boolean
}

/** Creates a single group for the flow, however many times it is asked to. */
export function useGroupCreation({ email, groups, onCreated, onRefused }: GroupCreationOptions) {
  const queryClient = useQueryClient()
  const [requestId] = useState(() => {
    const unanswered = readUnanswered(queryClient)?.creation.request.requestId
    const isPending = unanswered !== undefined && groups.every(({ id }) => id !== unanswered)
    return isPending ? unanswered : crypto.randomUUID()
  })
  const [kind, setKind] = useState<CreationKind>("answered")
  // Read at the moment of a tap, because a second one can come before the screen is drawn again.
  const isCreating = useRef(false)
  const isOpen = useRef(false)
  const failureToast = useRef<string | number | null>(null)
  const { mutate, isPending, error } = useMutation({
    mutationFn: async (creation: Creation) => {
      try {
        return await createGroup(queryClient, email, creation)
      } catch (failure) {
        // While the flow is open, a session that is over would take the answers away.
        rereadAccessIfUnanswered(queryClient, isOpen.current ? "none" : "active")
        throw failure
      }
    },
    networkMode: "always",
  })

  useEffect(() => {
    isOpen.current = true
    return () => {
      isOpen.current = false
      dismissFailure()
      // The other screens would offer to create a group that may already exist.
      rereadAccessIfUnanswered(queryClient, "active")
    }
  }, [queryClient])

  function dismissFailure() {
    if (failureToast.current !== null) toast.dismiss(failureToast.current)
    failureToast.current = null
  }

  function create(chosenKind: CreationKind, answers: Partial<GroupAnswers>, asksAccountName: boolean) {
    if (isCreating.current) return
    isCreating.current = true
    dismissFailure()
    setKind(chosenKind)
    const accountName = asksAccountName ? (answers.accountName ?? null) : null
    mutate(
      { accountName, request: { ...toRequest(answers), requestId } },
      {
        onSuccess: (created) => {
          announce(created, chosenKind)
          onCreated(created.group)
        },
        onError: (failure) => {
          isCreating.current = false
          if (failure instanceof AccountChangedError || onRefused(failure) || isSessionOver(failure)) return
          failureToast.current = toast.error(errorText(failure), {
            duration: Infinity,
            action: { label: "Tentar de novo", onClick: () => create(chosenKind, answers, asksAccountName) },
          })
        },
      }
    )
  }

  return { create, kind, isPending, error, isCreating: () => isCreating.current, dismissFailure }
}

function rereadAccessIfUnanswered(queryClient: QueryClient, refetchType: "none" | "active"): void {
  if (readUnanswered(queryClient)) void queryClient.invalidateQueries({ queryKey: accessQuery.queryKey, refetchType })
}

function announce({ group, hasEarlierAnswers }: CreatedGroup, kind: CreationKind) {
  if (hasEarlierAnswers) {
    toast.info(`${group.name} já tinha sido criado, com as respostas de antes. Você ajusta tudo em Configuração.`, {
      duration: 10_000,
    })
  } else if (kind === "skipped") {
    toast.success("Criamos com o padrão. Você ajusta tudo em Configuração.")
  } else {
    toast.success(`${group.name} criado. Agora, quem joga?`)
  }
}
