import { useRef, useState } from "react"
import type { AttendancePlayer, AttendanceResponse, GroupSummary, Session } from "@meujogo/shared"
import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { LoadError } from "../group-shell/load-error"
import { statusChoices, type AttendanceChange } from "./attendance-choices"
import { AttendanceHero } from "./attendance-hero"
import { AttendanceList } from "./attendance-list"
import { useAttendance, useSaveAttendance } from "./attendance-queries"
import { AttendanceSheet } from "./attendance-sheet"
import { MyAnswer } from "./my-answer"
import { OpenSpots } from "./open-spots"
import { isOperatorRole } from "./session-roles"
import { isOpen, isUpcoming } from "./session-status"
import { useHasPassed } from "./use-has-passed"

type AttendancePanelProps = { group: GroupSummary; session: Session; email: string }

/** Who goes to the game, and the answer of the reader. */
export function AttendancePanel({ group: { slug, role }, session, email }: AttendancePanelProps) {
  const { attendance, readAt, savingIds, error, reload } = useAttendance(slug, session)
  const save = useSaveAttendance(slug, session.id, email)

  if (!attendance) return error ? <LoadError onRetry={reload} /> : <AttendanceLoading />
  return (
    <LoadedAttendance
      attendance={attendance}
      readAt={readAt}
      session={session}
      isOperator={isOperatorRole(role)}
      savingIds={savingIds}
      onSave={(player, change) => save({ player, change })}
    />
  )
}

type LoadedAttendanceProps = {
  attendance: AttendanceResponse
  readAt: number
  session: Session
  isOperator: boolean
  savingIds: ReadonlySet<string>
  onSave: (player: AttendancePlayer, change: AttendanceChange) => void
}

function LoadedAttendance({ attendance, readAt, session, isOperator, savingIds, onSave }: LoadedAttendanceProps) {
  const { players, counter, openSpots } = attendance
  const [marking, setMarking] = useState<{ player: AttendancePlayer; isOpen: boolean } | null>(null)
  const listRef = useRef<HTMLElement>(null)
  const openedFrom = useRef<Element | null>(null)
  const isGameOpen = isOpen(session.status)

  function open(player: AttendancePlayer) {
    openedFrom.current = document.activeElement
    setMarking({ player, isOpen: true })
  }

  const close = () => setMarking((current) => current && { ...current, isOpen: false })

  /** The row can leave the list, even after it has the focus, when its new status is out of the filter. */
  function returnFocus(): boolean {
    setTimeout(() => {
      const list = listRef.current
      if (!list?.contains(document.activeElement)) list?.focus({ preventScroll: true })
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
        />
      ) : null}
      <AttendanceHero counter={counter} players={players} isOpen={isGameOpen}>
        {isOperator ? null : (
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
          isOperator && statusChoices(player, session).length > 0 ? () => open(player) : undefined
        }
      />
      {marking ? (
        <AttendanceSheet
          player={marking.player}
          session={session}
          isOpen={marking.isOpen}
          isSaving={savingIds.has(marking.player.id)}
          onChoose={(status) => {
            onSave(marking.player, { status })
            close()
          }}
          onClose={close}
          returnFocus={returnFocus}
        />
      ) : null}
    </>
  )
}

type MyAttendanceAnswerProps = Omit<LoadedAttendanceProps, "isOperator">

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
