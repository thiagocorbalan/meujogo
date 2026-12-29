import { useEffect, useRef, useState } from "react"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { JoinRequestRow } from "@meujogo/ui/components/mj/join-request-row"
import { ListGroup, SectionTitle } from "@meujogo/ui/components/mj/list"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@meujogo/ui/components/ui/alert-dialog"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { useQueryClient, type UseQueryResult } from "@tanstack/react-query"
import { ApiError, errorText } from "../../lib/api-client"
import { useAccess } from "../access/access-query"
import { SaveFailure } from "../courts/save-failure"
import { SaveButton } from "../forms/save-button"
import {
  AlreadyAnsweredError,
  isAnswering,
  useAnswerJoinRequest,
  type Answer,
  type JoinRequest,
} from "./join-request-queries"
import { answeredText, declineQuestion, requestDetail, requesterName } from "./member-texts"

type JoinRequestsProps = { slug: string; requests: UseQueryResult<JoinRequest[]> }

/** Who asked to enter. Without anybody waiting, there is nothing to show. */
export function JoinRequests({ slug, requests: { data: requests, isError, isFetching, refetch } }: JoinRequestsProps) {
  const queryClient = useQueryClient()
  const { access } = useAccess()
  const answer = useAnswerJoinRequest(slug, access.status === "signed_in" ? access.account.email : "")
  const sectionRef = useRef<HTMLElement>(null)
  const answeredId = useRef<string>(null)
  /** Stays while the question closes. */
  const [declined, setDeclined] = useState<JoinRequest | null>(null)
  const [isAsking, setIsAsking] = useState(false)
  const running = answer.isPending ? answer.variables : null
  // What was refused for good is told by a toast, and leaves nothing to try again.
  const failure = answer.error && !isOver(answer.error) ? answer : null

  useEffect(() => {
    if (answeredId.current === null || requests?.some(({ id }) => id === answeredId.current)) return
    answeredId.current = null
    // The button that had the focus went away with the row.
    if (document.activeElement === document.body) focusWhatStays()
  }, [requests])

  function focusWhatStays() {
    const stays = sectionRef.current ?? document.querySelector("h1")
    stays?.focus()
  }

  function send(next: Answer) {
    if (isAnswering(queryClient, slug)) return
    answeredId.current = next.request.id
    answer.mutate(next, {
      onSuccess: () => {
        toast.success(answeredText(next.request, next.type))
        setIsAsking(false)
      },
      onError: (error) => {
        if (!isOver(error)) return
        if (error instanceof AlreadyAnsweredError) toast.info("Esse pedido já foi respondido.")
        else toast.error(errorText(error))
        setIsAsking(false)
      },
    })
  }

  function askDecline(request: JoinRequest) {
    if (isAnswering(queryClient, slug)) return
    answer.reset()
    setDeclined(request)
    setIsAsking(true)
  }

  function returnFocus() {
    const isRowGoing = answer.isSuccess || (answer.error !== null && isOver(answer.error))
    if (!isRowGoing) return true
    queueMicrotask(focusWhatStays)
    return false
  }

  if (!requests) {
    if (!isError) return null
    return (
      <section className="flex flex-col gap-2">
        <SectionTitle title="Pendentes" />
        <ErrorMessage>Não deu para carregar os pedidos.</ErrorMessage>
        <SaveButton variant="secondary" isSaving={isFetching} onClick={() => void refetch()}>
          Tentar de novo
        </SaveButton>
      </section>
    )
  }

  return (
    <>
      {requests.length > 0 ? (
        <section
          ref={sectionRef}
          tabIndex={-1}
          aria-label="Pedidos pendentes"
          className="flex flex-col gap-2 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          <ListGroup title="Pendentes">
            {requests.map((request) => (
              <JoinRequestRow
                key={request.id}
                name={requesterName(request)}
                initials={initialsOf(requesterName(request))}
                photo={(request.choice.kind === "existing" && request.choice.player.avatarUrl) || undefined}
                detail={requestDetail(request)}
                answering={running?.request.id === request.id ? running.type : null}
                disabled={running !== null}
                onApprove={() => send({ request, type: "approve" })}
                onDecline={() => askDecline(request)}
              />
            ))}
          </ListGroup>
          {failure?.variables?.type === "approve" ? <SaveFailure error={failure.error} /> : null}
        </section>
      ) : null}
      {declined ? (
        <DeclineDialog
          request={declined}
          isOpen={isAsking}
          isSending={answer.isPending}
          error={failure?.variables?.type === "decline" ? failure.error : null}
          onCancel={() => setIsAsking(false)}
          onConfirm={() => send({ request: declined, type: "decline" })}
          returnFocus={returnFocus}
        />
      ) : null}
    </>
  )
}

type DeclineDialogProps = {
  request: JoinRequest
  isOpen: boolean
  isSending: boolean
  error: Error | null
  onCancel: () => void
  onConfirm: () => void
  /** Whether the focus goes back to the button that asked. */
  returnFocus: () => boolean
}

function DeclineDialog({ request, isOpen, isSending, error, onCancel, onConfirm, returnFocus }: DeclineDialogProps) {
  const { title, description } = declineQuestion(request)

  return (
    <AlertDialog open={isOpen} onOpenChange={(open) => (open || isSending ? undefined : onCancel())}>
      <AlertDialogContent finalFocus={returnFocus} className="wrap-anywhere">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {error ? <SaveFailure error={error} /> : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isSending}>Cancelar</AlertDialogCancel>
          <SaveButton variant="destructive" isSaving={isSending} onClick={onConfirm}>
            Recusar
          </SaveButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** The request is not here to answer any more, and the lists that were read again show what there is now. */
function isOver(error: Error): boolean {
  if (error instanceof AlreadyAnsweredError) return true
  return error instanceof ApiError && [403, 404, 409].includes(error.status)
}
