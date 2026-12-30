import { useEffect, useEffectEvent, useRef, useState } from "react"
import { flushSync } from "react-dom"
import type { DrawMode, DrawPreviewRequest, DrawPreviewResponse, PlayerIdentity, Session } from "@meujogo/shared"
import { useQueryClient } from "@tanstack/react-query"
import { AccountChangedError } from "../../lib/account-errors"
import { codeOf } from "../../lib/api-client"
import { displayName } from "../players/player-names"
import {
  boardOfPreview,
  hasSamePlaces,
  idsOf,
  movePlayer,
  savedBoard,
  type DrawBoard,
  type Place,
} from "./draw-board"
import { usePreviewDraw } from "./draw-queries"
import { isSavingSession, useSaveDraw } from "./session-queries"
import { isUpcoming } from "./session-status"

export const REPEATED_TEXT = "Não há outra divisão possível. Os times são os mesmos."

const OUTDATED_CODES: ReadonlySet<string | null> = new Set(["attendance_changed", "teams_locked"])

type DrawOptions = {
  slug: string
  session: Session
  email: string
  onSaved: () => void
}

type Outcome = {
  onSuccess: (preview: DrawPreviewResponse) => void
  onError?: () => void
}

/** The teams on the screen until they are saved. One request at a time, so no answer is older than the screen. */
export function useDraw({ slug, session, email, onSaved }: DrawOptions) {
  const queryClient = useQueryClient()
  const preview = usePreviewDraw(slug, session.id, email)
  const saving = useSaveDraw(slug, session.id, email)
  const [opening, setOpening] = useState(() => (session.teams.length > 0 ? savedBoard(session) : null))
  const [board, setBoard] = useState(opening)
  const [mode, setMode] = useState(session.config.drawMode)
  const [drawCount, setDrawCount] = useState(0)
  const [news, setNews] = useState("")
  const [isSaved, setIsSaved] = useState(false)
  /** Why the teams on the screen, which the API had taken, cannot be saved any more. */
  const [outdated, setOutdated] = useState<Error | null>(null)
  const hasOpened = useRef(false)
  // A second tap can come before the screen is drawn again.
  const isAsking = useRef(false)

  const failure = preview.error ?? saving.error ?? outdated
  // Of a change of account, a notice tells it.
  const hasFailureText = failure !== null && !(failure instanceof AccountChangedError)
  const canSave = board?.saveRefusal === null && !outdated && !preview.isPending
  const isLocked = () => isAsking.current || isSaved || isSavingSession(queryClient, slug)

  function ask(request: DrawPreviewRequest, { onSuccess, onError }: Outcome) {
    isAsking.current = true
    saving.reset()
    preview.mutate(request, {
      onSuccess,
      onError: (error) => {
        setNews("")
        onError?.()
        noteOutdated(error)
      },
      onSettled: () => {
        isAsking.current = false
      },
    })
  }

  function draw(nextMode: DrawMode) {
    if (isLocked()) return
    setMode(nextMode)
    setNews("Sorteando os times.")
    const teams = board ? idsOf(board).teams : []
    ask(
      { mode: nextMode, teams, queue: [], keepTeams: false },
      {
        onSuccess: (drawn) => {
          setOutdated(null)
          setBoard(boardOfPreview(drawn))
          setDrawCount((count) => count + 1)
          setNews(drawn.repeated ? REPEATED_TEXT : "Times sorteados.")
        },
        onError: () => setMode(mode),
      }
    )
  }

  /** Asks for the summary of the teams as they are. */
  function summarize(kept: DrawBoard, { onDone, onError }: { onDone?: () => void; onError?: () => void } = {}) {
    ask(
      { mode, ...idsOf(kept), keepTeams: true, attendanceVersion: kept.attendanceVersion ?? undefined },
      {
        onSuccess: (summarized) => {
          setBoard(boardOfPreview(summarized, kept.hadQueue))
          onDone?.()
        },
        onError,
      }
    )
  }

  /** `onUndone` is called with the player already back on the screen. */
  function move(player: PlayerIdentity, to: Place, onUndone: () => void) {
    if (!board?.attendanceVersion || isLocked()) return
    const moved = movePlayer(board, player.id, to)
    const place = to === "queue" ? "a fila" : `o ${board.teams[to]?.name ?? "time"}`
    setBoard(moved)
    summarize(moved, {
      onDone: () => setNews(`${displayName(player)} foi para ${place}.`),
      onError: () => {
        flushSync(() => setBoard(board))
        onUndone()
      },
    })
  }

  function save() {
    if (!board?.attendanceVersion || !canSave || isLocked()) return
    preview.reset()
    saving.mutate(
      { ...idsOf(board), attendanceVersion: board.attendanceVersion },
      {
        onSuccess: () => {
          setIsSaved(true)
          onSaved()
        },
        onError: noteOutdated,
      }
    )
  }

  function noteOutdated(error: Error) {
    if (OUTDATED_CODES.has(codeOf(error))) setOutdated(error)
  }

  function open(onDone?: () => void) {
    if (!isUpcoming(session.status)) return
    if (session.teams.length === 0) {
      draw(mode)
      return
    }
    const saved = savedBoard(session)
    setOutdated(null)
    setOpening(saved)
    setBoard(saved)
    summarize(saved, { onDone })
  }

  function retry() {
    setNews("Carregando os times.")
    open(() => setNews("Times carregados."))
  }

  const openOnce = useEffectEvent(() => {
    if (hasOpened.current) return
    hasOpened.current = true
    open()
  })
  useEffect(() => openOnce(), [])

  const isUnsaved = board !== null && !isSaved && !(opening && hasSamePlaces(opening, board))
  return {
    board,
    mode,
    /** Changes with each draw, and not when somebody is moved. */
    drawCount,
    /** What just happened, to be read out. */
    news,
    isUnsaved,
    /** The saved teams, which the API could not be asked about: only a new try or another draw goes on from here. */
    hasFailedToOpen: board !== null && !board.attendanceVersion && !outdated && preview.isError,
    isAsking: preview.isPending,
    isDrawing: preview.isPending && !preview.variables.keepTeams,
    isSaving: saving.isPending || isSaved,
    canSave,
    failure,
    /** Why the teams cannot be saved, when no failure has something to say first. */
    saveRefusal: hasFailureText || preview.isPending ? null : (board?.saveRefusal ?? null),
    draw,
    retry,
    move,
    save,
  }
}
