import { useEffect, useRef, useState } from "react"
import type { PlayerWithAttributes } from "@meujogo/shared"
import { useQueryClient } from "@tanstack/react-query"
import { accessQuery } from "../access/access-query"
import { dropUnsavedRatings, keepUnsavedRatings, readUnsavedRatings } from "./player-queries"
import { EMPTY_BOARD, receive } from "./rating-board"

type RatingBoardOptions = {
  slug: string
  /** The account that marks. */
  email: string
  /** Without it the board is emptied, because it holds the attributes of everybody. */
  canRate: boolean
  players: readonly PlayerWithAttributes[] | undefined
}

/**
 * The board of the screen. A session that ends takes the person to the sign-in and the screen away, so
 * what was marked waits in memory for the same account to come back.
 */
export function useRatingBoard({ slug, email, canRate, players }: RatingBoardOptions) {
  const queryClient = useQueryClient()
  const [board, setBoard] = useState(() => readUnsavedRatings(queryClient, slug, email) ?? EMPTY_BOARD)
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
    dropUnsavedRatings(queryClient, slug)
    return () => {
      const isSignedOut = queryClient.getQueryData(accessQuery.queryKey)?.status === "signed_out"
      const { current } = lastBoard
      if (isSignedOut && current.touched.size > 0) keepUnsavedRatings(queryClient, slug, { email, board: current })
    }
  }, [queryClient, slug, email])

  return { board, setBoard, wereMarksLost }
}
