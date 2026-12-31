import { useEffect } from "react"
import type { AttendancePlayer } from "@meujogo/shared"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { confirmAccount } from "../access/access-query"
import { attendanceQuery } from "../sessions/attendance-queries"

type SquadReadingOptions = {
  slug: string
  sessionId: string
  email: string
  /** For the notice that another account signed in. */
  unsaved: string
  /** What else has to be read, also only as the person who asked. */
  readMore?: () => Promise<unknown>
}

export type SquadReading = {
  /** Missing until they are read again, whatever was read before. */
  players: readonly AttendancePlayer[] | undefined
  error: Error | null
  retry: () => void
}

/** Reads who can come in, as the person who asked: to another account, the API can say that there is no such game. */
export function useSquadReading({ slug, sessionId, email, unsaved, readMore }: SquadReadingOptions): SquadReading {
  const queryClient = useQueryClient()
  const query = attendanceQuery(slug, sessionId)
  const {
    mutate: read,
    isSuccess: isRead,
    error,
  } = useMutation({
    mutationFn: async () => {
      await confirmAccount(queryClient, email, unsaved)
      // A read that has already started can be from before what changed.
      await queryClient.cancelQueries({ queryKey: query.queryKey })
      await Promise.all([queryClient.fetchQuery(query), readMore?.()])
    },
    networkMode: "always",
  })
  // From then on, what other devices change is read by itself.
  const { data } = useQuery({ ...query, enabled: isRead, staleTime: Infinity })

  useEffect(() => read(), [read])

  return { players: isRead ? data?.players : undefined, error, retry: read }
}
