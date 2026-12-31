import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import type { AttendancePlayer, AttendanceResponse, GroupSummary, Session } from "@meujogo/shared"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { useQuery } from "@tanstack/react-query"
import { LoadError } from "../group-shell/load-error"
import { teamOfPlayer } from "../match/application/on-field"
import { matchQuery } from "../match/ui/match-queries"
import { statusChoices, type AttendanceChange } from "./attendance-choices"
import { AttendanceHero } from "./attendance-hero"
import { AttendanceList } from "./attendance-list"
import { useAttendance, useSaveAttendance } from "./attendance-queries"
import { AttendanceSheet } from "./attendance-sheet"
import { DrawAction } from "./draw-action"
import { MyAnswer } from "./my-answer"
import { OpenSpots } from "./open-spots"
import { drawPath } from "./session-paths"
import { isOperatorRole } from "./session-roles"
import { isOpen, isUpcoming, openMatchOf } from "./session-status"
import { useHasPassed } from "./use-has-passed"

type AttendancePanelProps = { group: GroupSummary; session: Session; email: string }

/** Who goes to the game, and the answer of the reader. */
export function AttendancePanel({ group: { slug, role }, session, email }: AttendancePanelProps) {
  const router = useRouter()
  const { attendance, readAt, savingIds, error, reload } = useAttendance(slug, session, email)
  const save = useSaveAttendance(slug, session.id, email)
  const isOperator = isOperatorRole(role)
  const openMatchId = openMatchOf(session)?.id
  const { data: match } = useQuery({
    ...matchQuery({ slug, sessionId: session.id, matchId: openMatchId ?? "" }),
    enabled: isOperator && openMatchId !== undefined,
  })
  const isOnField = ({ id }: AttendancePlayer) =>
    match != null && match.status !== "finished" && teamOfPlayer(match, id) !== undefined

  if (!attendance) return error ? <LoadError onRetry={reload} /> : <AttendanceLoading />
  return (
    <LoadedAttendance
      attendance={attendance}
      readAt={readAt}
      session={session}
      isOperator={isOperator}
      isOnField={isOnField}
      savingIds={savingIds}
      onSave={(player, change) => save({ player, change })}
      onDraw={() => router.push(drawPath(slug, session.id))}
    />
  )
}

type LoadedAttendanceProps = {
  attendance: AttendanceResponse
  readAt: number
  session: Session
  isOperator: boolean
  /** In the match that is played now, or that waits for the tiebreak. */
  isOnField: (player: AttendancePlayer) => boolean
  savingIds: ReadonlySet<string>
  onSave: (player: AttendancePlayer, change: AttendanceChange) => void
  onDraw: () => void
}

type Marking = {
  playerId: string
  /** As the player was when the sheet started to close, so that its choices do not change on the way out. */
  leaving: AttendancePlayer | null
}

function LoadedAttendance({
  attendance,
  readAt,
  session,
  isOperator,
  isOnField,
  savingIds,
  onSave,
  onDraw,
}: LoadedAttendanceProps) {
  const { players, counter, openSpots } = attendance
  const [marking, setMarking] = useState<Marking | null>(null)
  const listRef = useRef<HTMLElement>(null)
  const openedFrom = useRef<Element | null>(null)
  const isGameOpen = isOpen(session.status)
  const marked = marking?.leaving ?? players.find(({ id }) => id === marking?.playerId)

  function open(player: AttendancePlayer) {
    openedFrom.current = document.activeElement
    setMarking({ playerId: player.id, leaving: null })
  }

  function close(player: AttendancePlayer) {
    setMarking({ playerId: player.id, leaving: player })
  }

  const focusList = () => listRef.current?.focus({ preventScroll: true })

  /** The row can leave the list, even after it has the focus, when its new status is out of the filter. */
  function returnFocus(): boolean {
    setTimeout(() => {
      if (!listRef.current?.contains(document.activeElement)) focusList()
    })
    return listRef.current?.contains(openedFrom.current) ?? false
  }

  return (
    <>
      {isGameOpen ? (
        <OpenSpots
          spots={openSpots}
          players={players}
          savingIds={savingIds}
          onPromote={isOperator ? (player, teamId) => onSave(player, { teamId }) : undefined}
          onFocusLost={focusList}
        />
      ) : null}
      <AttendanceHero counter={counter} players={players} session={session}>
        {isOperator ? (
          session.status === "preparing" ? <DrawAction missing={counter.missingForDraw} onDraw={onDraw} /> : null
        ) : (
          <MyAttendanceAnswer
            attendance={attendance}
            readAt={readAt}
            session={session}
            savingIds={savingIds}
            onSave={onSave}
          />
        )}
      </AttendanceHero>
      <AttendanceList
        players={players}
        session={session}
        isOperator={isOperator}
        listRef={listRef}
        onOpen={(player) =>
          isOperator && statusChoices(player, session, isOnField(player)).length > 0 ? () => open(player) : undefined
        }
      />
      {marking && marked ? (
        <AttendanceSheet
          player={marked}
          session={session}
          isOnField={isOnField(marked)}
          isOpen={marking.leaving === null}
          isSaving={savingIds.has(marked.id)}
          onChoose={(status) => {
            onSave(marked, { status })
            close(marked)
          }}
          onClose={() => close(marked)}
          returnFocus={returnFocus}
        />
      ) : null}
    </>
  )
}

type MyAttendanceAnswerProps = Omit<LoadedAttendanceProps, "isOperator" | "isOnField" | "onDraw">

function MyAttendanceAnswer({ attendance, readAt, session, savingIds, onSave }: MyAttendanceAnswerProps) {
  const { me, players, serverNow } = attendance
  const player = players.find(({ id }) => id === me?.playerId)
  const untilDeadlineMs = me ? Date.parse(me.answerDeadline) - Date.parse(serverNow) : Infinity
  const isDeadlinePast = useHasPassed(readAt + untilDeadlineMs)

  if (!me || !player) return null
  return (
    <MyAnswer
      player={player}
      answers={me.answers}
      isTooLate={isDeadlinePast && isUpcoming(session.status) && player.status === "declined"}
      isSaving={savingIds.has(player.id)}
      onAnswer={(answer) => onSave(player, { answer })}
    />
  )
}

function AttendanceLoading() {
  return (
    <div role="status" aria-label="Carregando a presença" className="flex flex-col gap-6">
      <Skeleton className="h-52 rounded-2xl" />
      <Skeleton className="h-10 rounded-full" />
      <Skeleton className="h-80 rounded-xl" />
    </div>
  )
}
