import { useEffect, useRef } from "react"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { JoinRequestRow } from "@meujogo/ui/components/mj/join-request-row"
import { ListGroup, SectionTitle } from "@meujogo/ui/components/mj/list"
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
import { answeredText, requestDetail, requesterName } from "./member-texts"

type JoinRequestsProps = { slug: string; requests: UseQueryResult<JoinRequest[]> }

/** Who asked to enter. Without anybody waiting, there is nothing to show. */
export function JoinRequests({ slug, requests: { data: requests, isError, isFetching, refetch } }: JoinRequestsProps) {
  const queryClient = useQueryClient()
  const { access } = useAccess()
  const answer = useAnswerJoinRequest(slug, access.status === "signed_in" ? access.account.email : "")
  const sectionRef = useRef<HTMLElement>(null)
  const answeredId = useRef<string>(null)
  const running = answer.isPending ? answer.variables : null

  useEffect(() => {
    if (answeredId.current === null || requests?.some(({ id }) => id === answeredId.current)) return
    answeredId.current = null
    // The button that had the focus went away with the row.
    if (document.activeElement === document.body) (sectionRef.current ?? document.querySelector("h1"))?.focus()
  }, [requests])

  function send(next: Answer) {
    if (isAnswering(queryClient, slug)) return
    answeredId.current = next.request.id
    answer.mutate(next, {
      onSuccess: () => toast.success(answeredText(next.request, next.type)),
      onError: (error) => {
        if (error instanceof AlreadyAnsweredError) toast.info("Esse pedido já foi respondido.")
        else if (isRefusal(error)) toast.error(errorText(error))
      },
    })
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
  if (requests.length === 0) return null

  const isShownInline = answer.error && !isRefusal(answer.error) && !(answer.error instanceof AlreadyAnsweredError)
  return (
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
            onDecline={() => send({ request, type: "decline" })}
          />
        ))}
      </ListGroup>
      {isShownInline ? <SaveFailure error={answer.error} /> : null}
    </section>
  )
}

/** The API said no, and the lists that were read again show what there is now. */
function isRefusal(error: Error): boolean {
  return error instanceof ApiError && [403, 404, 409].includes(error.status)
}
