import { useEffect, useRef, useState } from "react"
import type { PlayerWithAttributes } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQueryClient } from "@tanstack/react-query"
import { accessQuery } from "../access/access-query"
import { dropUnsavedRatings, keepUnsavedRatings, readUnsavedRatings } from "./player-queries"
import { EMPTY_BOARD, receive } from "./rating-board"

type RatingBoardOptions = {
  groupId: string
  /** The account that marks. */
  email: string
  /** Without it the board is emptied, because it holds the attributes of everybody. */
  canRate: boolean
  players: readonly PlayerWithAttributes[] | undefined
}

/**
 * The board of the screen. A session that ends takes the person to the sign-in and the screen away, so
 * what was marked waits in memory for the same account to come back. When another account takes over with
 * the screen still open, a notice says that the marks were not saved.
 */
export function useRatingBoard({ groupId, email, canRate, players }: RatingBoardOptions) {
  const queryClient = useQueryClient()
  const [board, setBoard] = useState(() => readUnsavedRatings(queryClient, groupId, email) ?? EMPTY_BOARD)
  const [wereMarksLost, setWereMarksLost] = useState(false)
  const lastBoard = useRef(board)

  if (!canRate && board !== EMPTY_BOARD) {
    setBoard(EMPTY_BOARD)
    setWereMarksLost(board.touched.size > 0)
  }
  if (canRate && wereMarksLost) setWereMarksLost(false)
  if (canRate && players && players !== board.source) setBoard(receive(board, players))

  useEffect(() => {
    lastBoard.current = board
  }, [board])

  useEffect(() => {
    dropUnsavedRatings(queryClient, groupId)
    return () => {
      const { current } = lastBoard
      if (current.touched.size === 0) return
      const access = queryClient.getQueryData(accessQuery.queryKey)
      if (access?.status === "signed_out") keepUnsavedRatings(queryClient, groupId, { email, board: current })
      if (access?.status === "signed_in" && access.account.email !== email) {
        toast.error("Outra conta entrou neste navegador. O que estava marcado não foi salvo.")
      }
    }
  }, [queryClient, groupId, email])

  return { board, setBoard, wereMarksLost }
}
