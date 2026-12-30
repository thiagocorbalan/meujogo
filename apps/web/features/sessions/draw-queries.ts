import { drawPreviewResponseSchema, type DrawPreviewRequest } from "@meujogo/shared"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { apiWrite } from "../../lib/api-client"
import { confirmAccount } from "../access/access-query"
import { refreshAfterRefusal, sessionPathOf } from "./session-queries"

/** Draws, or summarizes the teams that were sent, without writing anything. */
export function usePreviewDraw(slug: string, id: string, email: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (request: DrawPreviewRequest) => {
      await confirmAccount(queryClient, email, request.keepTeams ? "Os times não mudaram." : "O sorteio não foi feito.")
      return apiWrite("POST", `${sessionPathOf(slug, id)}/draw/preview`, drawPreviewResponseSchema, request)
    },
    networkMode: "always",
    // The answer can have the attributes of the players, which do not outlive the screen.
    gcTime: 0,
    onError: (error) => refreshAfterRefusal(queryClient, slug, error),
  })
}
