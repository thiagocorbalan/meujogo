import { ListGroup, ListRow, StatusChip } from "@meujogo/ui/components/mj/list"
import { GroupCrest } from "@meujogo/ui/components/mj/group-crest"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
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
  const requests = useQuery(myJoinRequestsQuery).data ?? []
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
