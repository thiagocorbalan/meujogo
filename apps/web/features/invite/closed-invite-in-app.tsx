import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { ListGroup, ListRow, SectionTitle, StatusChip } from "@meujogo/ui/components/mj/list"
import { GroupCrest } from "@meujogo/ui/components/mj/group-crest"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { SaveButton } from "../forms/save-button"
import { crestColors } from "../group-shell/crest-colors"
import { ClosedInvite } from "./closed-invite"
import { invitePendingPath } from "./invite-paths"
import { myJoinRequestsQuery, type ClosedReason } from "./invite-queries"

/** For who is signed in. The link can expire while a request waits, so the requests of the person are here too. */
export function ClosedInviteInApp({ reason, token }: { reason: ClosedReason; token: string }) {
  return (
    <ClosedInvite reason={reason}>
      {reason === "invite_expired" ? <MyRequests token={token} /> : null}
      <Link href="/" className={buttonVariants({ variant: "secondary" })}>
        Ir para o início
      </Link>
    </ClosedInvite>
  )
}

function MyRequests({ token }: { token: string }) {
  const { data: requests, isError, isFetching, refetch } = useQuery(myJoinRequestsQuery)

  if (isError) {
    return (
      <div className="flex w-full flex-col gap-2 text-left">
        <SectionTitle title="Seus pedidos" />
        <ErrorMessage>Não deu para carregar seus pedidos.</ErrorMessage>
        <SaveButton variant="secondary" isSaving={isFetching} onClick={() => void refetch()}>
          Tentar de novo
        </SaveButton>
      </div>
    )
  }
  if (!requests) {
    return (
      <div role="status" aria-label="Carregando seus pedidos" className="w-full">
        <Skeleton className="h-16 rounded-xl" />
      </div>
    )
  }
  if (requests.length === 0) return null

  return (
    <div className="w-full text-left">
      <ListGroup title="Seus pedidos">
        {requests.map(({ groupId, group, status }) => (
          <ListRow
            key={groupId}
            height="tall"
            start={<GroupCrest name={group.name} emblem={group.emblemUrl} {...crestColors(group.accentColor)} />}
            title={group.name}
            end={<StatusChip>{status === "pending" ? "Pendente" : "Recusado"}</StatusChip>}
            chevron
            href={invitePendingPath(token, groupId)}
            linkComponent={Link}
          />
        ))}
      </ListGroup>
    </div>
  )
}
