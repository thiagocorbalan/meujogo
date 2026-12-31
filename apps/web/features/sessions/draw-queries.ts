import { drawPreviewResponseSchema, type DrawPreviewRequest } from "@meujogo/shared"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { apiWrite } from "../../lib/api-client"
import { confirmAccount } from "../access/access-query"
import { refreshAfterRefusal, sessionPathOf } from "./session-queries"

type PreviewAsk = DrawPreviewRequest & {
  /** Nobody waits for it, so there is nothing to say when another account signed in. */
  isUnasked?: boolean
}

/** Draws, or summarizes the teams that were sent, without writing anything. */
export function usePreviewDraw(slug: string, id: string, accountId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ isUnasked = false, ...request }: PreviewAsk) => {
      const undone = request.keepTeams ? "Os times não mudaram." : "O sorteio não foi feito."
      await confirmAccount(queryClient, accountId, isUnasked ? null : undone)
      return apiWrite("POST", `${sessionPathOf(slug, id)}/draw/preview`, drawPreviewResponseSchema, request)
    },
    networkMode: "always",
    // The answer can have the attributes of the players, which do not outlive the screen.
    gcTime: 0,
    onError: (error) => refreshAfterRefusal(queryClient, slug, error),
  })
}
