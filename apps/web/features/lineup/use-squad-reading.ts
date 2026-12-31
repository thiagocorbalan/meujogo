import { useEffect } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { confirmAccount } from "../access/access-query"
import { attendanceQuery } from "../sessions/attendance-queries"

type SquadReadingOptions = {
  slug: string
  sessionId: string
  email: string
  /** For the notice that another account signed in. */
  unsaved: string
}

export type SquadReading = { isRead: boolean; error: Error | null; retry: () => void }

/** Reads who can come in, as the person who asked: to another account, the API can say that there is no such game. */
export function useSquadReading({ slug, sessionId, email, unsaved }: SquadReadingOptions): SquadReading {
  const queryClient = useQueryClient()
  const {
    mutate: confirm,
    isSuccess: isConfirmed,
    error: unconfirmed,
  } = useMutation({ mutationFn: () => confirmAccount(queryClient, email, unsaved), networkMode: "always" })
  const { data, error, refetch } = useQuery({ ...attendanceQuery(slug, sessionId), enabled: isConfirmed })

  useEffect(() => confirm(), [confirm])

  return {
    isRead: data !== undefined,
    error: unconfirmed ?? error,
    retry: () => {
      if (isConfirmed) void refetch()
      else confirm()
    },
  }
}
