import { useEffect, useEffectEvent, useRef, useState } from "react"
import { flushSync } from "react-dom"
import type { DrawMode, DrawPreviewRequest, DrawPreviewResponse, PlayerIdentity, Session } from "@meujogo/shared"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { AccountChangedError } from "../../lib/account-errors"
import { ApiError, codeOf } from "../../lib/api-client"
import { useSessionLive } from "../live/use-session-live"
import { displayName } from "../players/player-names"
import { attendanceQuery } from "./attendance-queries"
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
import { isSavingSession, sessionQuery, useSaveDraw } from "./session-queries"
import { isUpcoming } from "./session-status"
import { useRecheck } from "./use-recheck"

export const REPEATED_TEXT = "Não há outra divisão possível. Os times são os mesmos."

const OUTDATED_CODES: ReadonlySet<string | null> = new Set(["attendance_changed", "teams_locked"])

type DrawOptions = {
  slug: string
  session: Session
  accountId: string
  onSaved: () => void
}

type Outcome = {
  onSuccess: (preview: DrawPreviewResponse) => void
  onError?: () => void
  /** Because of what somebody else did, and not of a tap. */
  isUnasked?: boolean
}

type SummaryOptions = Omit<Outcome, "onSuccess"> & { onDone?: () => void }

/** The teams on the screen until they are saved. One request at a time, so no answer is older than the screen. */
export function useDraw({ slug, session, accountId, onSaved }: DrawOptions) {
  const queryClient = useQueryClient()
  const preview = usePreviewDraw(slug, session.id, accountId)
  const saving = useSaveDraw(slug, session.id, accountId)
  /** Asks whether the teams on the screen still stand, apart from what the person asks for. */
  const checking = usePreviewDraw(slug, session.id, accountId)
  const [opening, setOpening] = useState(() => (session.teams.length > 0 ? savedBoard(session) : null))
  const [board, setBoard] = useState(opening)
  const [mode, setMode] = useState(session.config.drawMode)
  const [drawCount, setDrawCount] = useState(0)
  const [replacedCount, setReplacedCount] = useState(0)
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
  const isBusy = preview.isPending || saving.isPending || isSaved
  const isUnsaved = board !== null && !isSaved && !(opening && hasSamePlaces(opening, board))
  const hasFailedToOpen = board !== null && !board.attendanceVersion && !outdated && preview.isError
  /** Too few people to draw, which the attendance can solve. */
  const isShort = board === null && codeOf(preview.error) === "not_enough_players"
  const attendance = useQuery({ ...attendanceQuery(slug, session.id), enabled: isShort })
  const { askForCheck, checkLater } = useRecheck(check, isBusy || attendance.isFetching)
  useSessionLive(slug, session.id, { onRead: askForCheck, staysWhenSessionIsOver: true })
  const isLocked = () => isAsking.current || isSaved || isSavingSession(queryClient, slug)

  /** What the person asks for goes first, and is checked once it ends. */
  function postponeCheck() {
    if (!checking.isPending) return
    checking.reset()
    askForCheck()
  }

  function ask(request: DrawPreviewRequest, { onSuccess, onError, isUnasked }: Outcome) {
    isAsking.current = true
    postponeCheck()
    saving.reset()
    preview.mutate({ ...request, isUnasked }, {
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

  function drawAs(nextMode: DrawMode, isUnasked: boolean) {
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
        isUnasked,
      }
    )
  }

  function draw(nextMode: DrawMode) {
    drawAs(nextMode, false)
  }

  /** Asks for the summary of the teams as they are. */
  function summarize(kept: DrawBoard, { onDone, onError, isUnasked }: SummaryOptions = {}) {
    ask(
      { mode, ...idsOf(kept), keepTeams: true, attendanceVersion: kept.attendanceVersion ?? undefined },
      {
        onSuccess: (summarized) => {
          setBoard(boardOfPreview(summarized, kept.hadQueue))
          onDone?.()
        },
        onError,
        isUnasked,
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
    postponeCheck()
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

  function open(game: Session, { onDone, isUnasked = false }: SummaryOptions = {}) {
    if (!isUpcoming(game.status)) return
    if (game.teams.length === 0) {
      drawAs(mode, isUnasked)
      return
    }
    const saved = savedBoard(game)
    setOutdated(null)
    setOpening(saved)
    setBoard(saved)
    summarize(saved, { onDone, isUnasked })
  }

  function retry() {
    setNews("Carregando os times.")
    open(session, { onDone: () => setNews("Times carregados.") })
  }

  const openOnce = useEffectEvent(() => {
    if (hasOpened.current) return
    hasOpened.current = true
    open(session)
  })
  useEffect(() => openOnce(), [])

  /**
   * The game was read again: takes what somebody else saved, or asks whether what is on the screen still stands.
   * Returns whether there was something to ask.
   */
  function check(): boolean {
    // The game of the last render can be from before the read.
    const latest = queryClient.getQueryData(sessionQuery(slug, session.id).queryKey)
    if (!latest || hasFailedToOpen || !isUpcoming(latest.status)) return false
    const saved = latest.teams.length > 0 ? savedBoard(latest) : null
    if (saved && board && hasSamePlaces(saved, board)) confirmTeams(board, { saved })
    else if (saved && !isUnsaved) replaceWithSaved(latest)
    else if (board?.attendanceVersion && !outdated) confirmTeams(board, { attendanceVersion: board.attendanceVersion })
    else if (isShort && hasMissingChanged()) drawInstead()
    else return false
    return true
  }

  function replaceWithSaved(latest: Session) {
    setReplacedCount((count) => count + 1)
    setNews("Carregando os times.")
    open(latest, { onDone: () => setNews("Times carregados."), isUnasked: true })
  }

  function drawInstead() {
    setReplacedCount((count) => count + 1)
    drawAs(mode, true)
  }

  /** Otherwise a draw would be refused again, and the API takes only a few per minute. */
  function hasMissingChanged(): boolean {
    const latest = queryClient.getQueryData(attendanceQuery(slug, session.id).queryKey)
    const told = preview.error instanceof ApiError ? preview.error.details.missingPlayers : undefined
    return latest !== undefined && latest.counter.missingForDraw !== told
  }

  /** Nothing on the screen waits for the answer. Without a version, the API compares with what is `saved`. */
  function confirmTeams(kept: DrawBoard, { saved, attendanceVersion }: { saved?: DrawBoard; attendanceVersion?: string }) {
    checking.mutate(
      { mode, ...idsOf(kept), keepTeams: true, attendanceVersion, isUnasked: true },
      {
        onSuccess: (confirmed) => {
          setBoard({ ...boardOfPreview(confirmed, kept.hadQueue), repeated: kept.repeated })
          if (saved) setOpening(saved)
          if (outdated) forgetFailures()
        },
        onError: (error) => {
          if (canPass(error)) checkLater()
          if (!OUTDATED_CODES.has(codeOf(error))) return
          // What failed before would be told in the place of this.
          forgetFailures()
          setOutdated(error)
        },
      }
    )
  }

  function forgetFailures() {
    preview.reset()
    saving.reset()
    setOutdated(null)
  }

  return {
    board,
    mode,
    /** Changes with each draw, and not when somebody is moved. */
    drawCount,
    /** Changes when what was on the screen gives place to other teams because of somebody else. */
    replacedCount,
    /** What just happened, to be read out. */
    news,
    isUnsaved,
    /** The saved teams, which the API could not be asked about: only a new try or another draw goes on from here. */
    hasFailedToOpen,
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

/** Whether the same request can work later. */
function canPass(error: Error): boolean {
  if (error instanceof ApiError) return error.status === 429 || error.status >= 500
  return !(error instanceof AccountChangedError)
}
