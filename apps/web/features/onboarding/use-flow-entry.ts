import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { meQuery } from "./group-creation"
import { groupLimitQuery } from "./group-limit"

type FlowEntry =
  | { status: "loading" }
  | { status: "error" }
  | { status: "blocked"; onWaitlist: boolean }
  | { status: "ready"; asksAccountName: boolean }

/** Whether the person can go into the flow, and what it has to ask. */
export function useFlowEntry() {
  const queryClient = useQueryClient()
  const limit = useQuery(groupLimitQuery)
  const me = useQuery(meQuery)
  // Decided once, so that the question does not go away in the middle of the flow.
  const [asksAccountName, setAsksAccountName] = useState<boolean | null>(null)
  if (me.data && asksAccountName === null) setAsksAccountName(me.data.name === null)

  function resolveEntry(): FlowEntry {
    if (limit.data && !limit.data.canCreate) return { status: "blocked", onWaitlist: limit.data.onWaitlist }
    if (limit.data && asksAccountName !== null) return { status: "ready", asksAccountName }
    return { status: limit.isError || me.isError ? "error" : "loading" }
  }

  return {
    entry: resolveEntry(),
    /** Known before the rest of the entry, and enough to show the steps. */
    canCreate: limit.data?.canCreate ?? false,
    retry: () => {
      if (limit.isError) void limit.refetch()
      if (me.isError) void me.refetch()
    },
    rereadLimit: () => void queryClient.resetQueries({ queryKey: groupLimitQuery.queryKey }),
    askAccountName: () => setAsksAccountName(true),
  }
}
