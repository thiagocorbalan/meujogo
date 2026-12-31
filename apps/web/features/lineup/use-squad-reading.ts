import { useEffect } from "react"
import type { AttendancePlayer } from "@meujogo/shared"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { readAgain } from "../../lib/read-again"
import { confirmAccount, type AccountKey } from "../access/access-query"
import { attendanceQuery } from "../sessions/attendance-queries"

type SquadReadingOptions = {
  slug: string
  sessionId: string
  account: AccountKey
  /** For the notice that another account signed in. */
  unsaved: string
  /** What else has to be read, also only as the person who asked. */
  readMore?: () => Promise<unknown>
  /** What `readMore` is about: everything is read again for another one. */
  subject?: string
}

export type SquadReading = {
  /** Missing until they are read again, whatever was read before. */
  players: readonly AttendancePlayer[] | undefined
  error: Error | null
  retry: () => void
}

/** Reads who can come in, as the person who asked: to another account, the API can say that there is no such game. */
export function useSquadReading({ slug, sessionId, account, unsaved, readMore, subject = "" }: SquadReadingOptions): SquadReading {
  const queryClient = useQueryClient()
  const query = attendanceQuery(slug, sessionId)
  const {
    mutate: read,
    isSuccess,
    variables,
    error,
  } = useMutation<void, Error, string>({
    mutationFn: async () => {
      await confirmAccount(queryClient, account, unsaved)
      await Promise.all([readAgain(queryClient, query), readMore?.()])
    },
    networkMode: "always",
  })
  const isRead = isSuccess && variables === subject
  // From then on, what other devices change is read by itself.
  const { data } = useQuery({ ...query, enabled: isRead, staleTime: Infinity })

  useEffect(() => read(subject), [read, subject])

  return { players: isRead ? data?.players : undefined, error, retry: () => read(subject) }
}
