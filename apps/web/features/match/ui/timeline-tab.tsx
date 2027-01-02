import { useState } from "react"
import type { MatchEvent } from "@meujogo/shared"
import { ListGroup } from "@meujogo/ui/components/mj/list"
import { TimelineRow } from "@meujogo/ui/components/mj/timeline-row"
import { Button } from "@meujogo/ui/components/ui/button"
import { deviceMoment } from "../../../lib/device-clock"
import { isOfLineup } from "../application/command-of"
import type { CorrectableEvent } from "../application/event-draft"
import type { ReceivedMatch } from "../application/match-gateway"
import { assistantsOf, matchAt, teamsOf } from "../application/on-field"
import { timelineOf } from "../application/timeline-of"
import { AssistSheet } from "./assist-sheet"
import { eventIcon } from "./event-icon"
import { eventText, isPenaltyGoal, minuteLabel } from "./match-texts"

type TimelineTabProps = {
  match: ReceivedMatch
  unsentIds?: ReadonlySet<string | null> | undefined
  /** Whether the reader is offered to complete a goal that has no assist. */
  canComplete: (event: MatchEvent) => boolean
  onComplete: (goal: MatchEvent, assistPlayerId: string) => void
  canCorrect: (event: CorrectableEvent) => boolean
  onCorrect: (event: CorrectableEvent) => void
  /** Of the text that says why nothing can be corrected for now. */
  blockedById?: string | undefined
  onAskingAssist: (isAsking: boolean) => void
}

export function TimelineTab({ match, unsentIds, canComplete, onComplete, canCorrect, onCorrect, blockedById, onAskingAssist }: TimelineTabProps) {
  const [goalId, setGoalId] = useState<string | null>(null)
  // The sheet also closes by itself, when the goal is no longer in the match.
  const goal = match.events.find(({ id }) => id === goalId)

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
            isPending={unsentIds?.has(event.id) ?? false}
            onAsk={canComplete(event) ? () => setGoalId(event.id) : undefined}
            onCorrect={!isOfLineup(event) && canCorrect(event) ? () => onCorrect(event) : undefined}
            blockedById={blockedById}
          />
        ))}
      </ListGroup>
      <AssistSheet
        match={match}
        goal={goal}
        matesOf={(asked) => assistantsOf(matchAt(match, asked.minuteS, deviceMoment()), asked)}
        onChoose={(asked, playerId) => {
          onComplete(asked, playerId)
          setGoalId(null)
        }}
        onClose={() => setGoalId(null)}
        onHold={onAskingAssist}
      />
    </>
  )
}

type EventRowProps = {
  match: ReceivedMatch
  event: MatchEvent
  isPending: boolean
  onAsk?: () => void
  onCorrect?: () => void
  blockedById?: string | undefined
}

function EventRow({ match, event, isPending, onAsk, onCorrect, blockedById }: EventRowProps) {
  const [a, b] = teamsOf(match)
  const team = event.teamId === a.id ? a : b
  const text = eventText(match, event)
  return (
    <TimelineRow
      onOpen={onCorrect}
      openLabel={`Corrigir lance: ${text}`}
      blockedById={blockedById}
      hex={team.colorHex}
      teamName={team.name}
      minute={event.minuteS === null ? undefined : minuteLabel(event.minuteS)}
      icon={eventIcon(event)}
      isPending={isPending}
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
