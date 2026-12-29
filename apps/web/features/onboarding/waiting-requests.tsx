import { useEffect, useRef } from "react"
import type { MyJoinRequests } from "@meujogo/shared"
import { GroupCrest } from "@meujogo/ui/components/mj/group-crest"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import { crestColors } from "../group-shell/crest-colors"
import { myJoinRequestsQuery } from "../invite/invite-queries"

type Requests = MyJoinRequests["requests"]

const NONE: Requests = []

const pendingOf = (requests: Requests) => requests.filter(({ status }) => status === "pending")

/** The groups that did not answer the person yet. Without any, or while it is not known, there is nothing to show. */
export function WaitingRequests() {
  const { data: waiting = NONE } = useQuery({ ...myJoinRequestsQuery, select: pendingOf })
  useAccessOnceAnswered(waiting)

  if (waiting.length === 0) return null
  return (
    <div className="w-full pb-2 text-left">
      <ListGroup title="Falta aprovarem sua entrada">
        {waiting.map(({ groupId, group }) => (
          <ListRow
            key={groupId}
            height="tall"
            start={<GroupCrest name={group.name} emblem={group.emblemUrl} {...crestColors(group.accentColor)} />}
            title={<span className="line-clamp-2 whitespace-normal wrap-anywhere">{group.name}</span>}
          />
        ))}
      </ListGroup>
    </div>
  )
}

/** A request that stops waiting may have been approved, and then the access says which group to open. */
function useAccessOnceAnswered(waiting: Requests): void {
  const queryClient = useQueryClient()
  const last = useRef(waiting)

  useEffect(() => {
    const wasAnswered = last.current.some(({ groupId }) => !waiting.some((each) => each.groupId === groupId))
    last.current = waiting
    if (wasAnswered) void queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEY })
  }, [waiting, queryClient])
}
