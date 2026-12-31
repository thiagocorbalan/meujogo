import { useEffect, useState } from "react"
import type { MatchEvent } from "@meujogo/shared"
import { ListGroup } from "@meujogo/ui/components/mj/list"
import { TimelineRow } from "@meujogo/ui/components/mj/timeline-row"
import { Button } from "@meujogo/ui/components/ui/button"
import { deviceNow } from "../../../lib/device-clock"
import { SheetStep } from "../../forms/sheet-step"
import { isOfLineup } from "../application/command-of"
import type { CorrectableEvent } from "../application/event-draft"
import type { ReceivedMatch } from "../application/match-gateway"
import { assistantsOf, matchAt, teamsOf } from "../application/on-field"
import { timelineOf } from "../application/timeline-of"
import { FieldPlayerPicker } from "./field-player-picker"
import { eventIcon } from "./event-icon"
import { QuestionSheet } from "../../forms/question-sheet"
import { eventText, isPenaltyGoal, minuteLabel } from "./match-texts"

type TimelineTabProps = {
  match: ReceivedMatch
  /** Whether the reader is offered to complete a goal that has no assist. */
  canComplete: (event: MatchEvent) => boolean
  onComplete: (goal: MatchEvent, assistPlayerId: string) => void
  canCorrect: (event: CorrectableEvent) => boolean
  onCorrect: (event: CorrectableEvent) => void
  onAskingAssist: (isAsking: boolean) => void
}

export function TimelineTab({ match, canComplete, onComplete, canCorrect, onCorrect, onAskingAssist }: TimelineTabProps) {
  const [goalId, setGoalId] = useState<string | null>(null)
  // The sheet also closes by itself, when the goal is no longer in the match.
  const goal = match.events.find(({ id }) => id === goalId)
  const isAsking = goal !== undefined

  useEffect(() => {
    onAskingAssist(isAsking)
    return () => onAskingAssist(false)
  }, [onAskingAssist, isAsking])

  if (match.events.length === 0) {
    return <p className="py-6 text-center text-sm font-medium text-muted-foreground">Nenhum lance ainda.</p>
  }

  return (
    <>
      <ListGroup>
        {timelineOf(match.events).map((event) => (
          <EventRow
            key={event.id}
            match={match}
            event={event}
            onAsk={canComplete(event) ? () => setGoalId(event.id) : undefined}
            onCorrect={!isOfLineup(event) && canCorrect(event) ? () => onCorrect(event) : undefined}
          />
        ))}
      </ListGroup>
      <AssistSheet
        match={match}
        goal={goal}
        onChoose={onComplete}
        onClose={() => setGoalId(null)}
      />
    </>
  )
}

type EventRowProps = { match: ReceivedMatch; event: MatchEvent; onAsk?: () => void; onCorrect?: () => void }

function EventRow({ match, event, onAsk, onCorrect }: EventRowProps) {
  const [a, b] = teamsOf(match)
  const team = event.teamId === a.id ? a : b
  const text = eventText(match, event)
  return (
    <TimelineRow
      onOpen={onCorrect}
      openLabel={`Corrigir lance: ${text}`}
      hex={team.colorHex}
      teamName={team.name}
      minute={event.minuteS === null ? undefined : minuteLabel(event.minuteS)}
      icon={eventIcon(event)}
      mark={isPenaltyGoal(event) ? "pen" : undefined}
      action={
        onAsk ? (
          <Button variant="ghost" className="h-11 px-0 text-sm" aria-label={`Completar assistência: ${text}`} onClick={onAsk}>
            Completar assistência
          </Button>
        ) : undefined
      }
    >
      {text}
    </TimelineRow>
  )
}

type AssistSheetProps = {
  match: ReceivedMatch
  /** Without one, the sheet is closed. */
  goal: MatchEvent | undefined
  onChoose: (goal: MatchEvent, assistPlayerId: string) => void
  onClose: () => void
}

function AssistSheet({ match, goal, onChoose, onClose }: AssistSheetProps) {
  const [shown, setShown] = useState(goal)
  // Stays on the way out.
  if (goal && goal !== shown) setShown(goal)
  const team = teamsOf(match).find(({ id }) => id === shown?.teamId)

  return (
    <QuestionSheet isOpen={goal !== undefined} onClose={onClose}>
      {shown && team ? (
        <SheetStep title="Assistência de?" description={eventText(match, shown)}>
          <FieldPlayerPicker
            label="Assistência de?"
            teams={[{ ...team, players: assistantsOf(matchAt(match, shown.minuteS, deviceNow()), shown) }]}
            onChoose={(playerId) => {
              if (!goal) return
              onChoose(goal, playerId)
              onClose()
            }}
          />
        </SheetStep>
      ) : null}
    </QuestionSheet>
  )
}
