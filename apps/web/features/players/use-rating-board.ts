import { useEffect, useRef, useState } from "react"
import type { PlayerWithAttributes } from "@meujogo/shared"
import { useQueryClient } from "@tanstack/react-query"
import { warnAccountChanged, warnMaybeSaved } from "../../lib/account-notice"
import { accessQuery, isAnotherSignedIn } from "../access/access-query"
import { dropUnsavedRatings, keepUnsavedRatings, readUnsavedRatings, UNSAVED_RATINGS_TEXT } from "./player-queries"
import { EMPTY_BOARD, receive } from "./rating-board"

type RatingBoardOptions = {
  groupId: string
  /** The account that marks. */
  accountId: string
  /** Without it the board is emptied, because it holds the attributes of everybody. */
  canRate: boolean
  players: readonly PlayerWithAttributes[] | undefined
  isSaving: boolean
}

/**
 * The board of the screen. A session that ends takes the person to the sign-in and the screen away, so
 * what was marked waits in memory for the same account to come back. When another account takes over with
 * the screen still open, a notice says so, and that the marks were not saved unless a save is on its way.
 */
export function useRatingBoard({ groupId, accountId, canRate, players, isSaving }: RatingBoardOptions) {
  const queryClient = useQueryClient()
  const [board, setBoard] = useState(() => readUnsavedRatings(queryClient, groupId, accountId) ?? EMPTY_BOARD)
  const [wereMarksLost, setWereMarksLost] = useState(false)
  const lastBoard = useRef(board)
  const wasSaving = useRef(isSaving)

  if (!canRate && board !== EMPTY_BOARD) {
    setBoard(EMPTY_BOARD)
    setWereMarksLost(board.touched.size > 0)
  }
  if (canRate && wereMarksLost) setWereMarksLost(false)
  if (canRate && players && players !== board.source) setBoard(receive(board, players))

  useEffect(() => {
    lastBoard.current = board
    wasSaving.current = isSaving
  }, [board, isSaving])

  useEffect(() => {
    dropUnsavedRatings(queryClient, groupId)
    return () => {
      const { current } = lastBoard
      if (current.touched.size === 0) return
      const access = queryClient.getQueryData(accessQuery.queryKey)
      if (access?.status === "signed_out") keepUnsavedRatings(queryClient, groupId, { accountId, board: current })
      if (!isAnotherSignedIn(queryClient, accountId)) return
      if (wasSaving.current) warnMaybeSaved()
      else warnAccountChanged(UNSAVED_RATINGS_TEXT)
    }
  }, [queryClient, groupId, accountId])

  return { board, setBoard, wereMarksLost }
}
