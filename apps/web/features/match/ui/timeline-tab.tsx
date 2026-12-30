import { useState } from "react"
import type { MatchEvent } from "@meujogo/shared"
import { ListGroup } from "@meujogo/ui/components/mj/list"
import { TimelineRow } from "@meujogo/ui/components/mj/timeline-row"
import { Button } from "@meujogo/ui/components/ui/button"
import { iconPath } from "@meujogo/ui/icons"
import { SheetStep } from "../../forms/sheet-step"
import { assistantsOf } from "../application/assistants-of"
import type { ReceivedMatch } from "../application/match-gateway"
import { timelineOf } from "../application/timeline-of"
import { FieldPlayerPicker } from "./field-player-picker"
import { MatchSheet } from "./match-sheet"
import { eventText, isPenaltyGoal, minuteLabel } from "./match-texts"

type TimelineTabProps = {
  match: ReceivedMatch
  /** Whether the reader is offered to complete a goal that has no assist. */
  canComplete: (event: MatchEvent) => boolean
  onComplete: (goal: MatchEvent, assistPlayerId: string) => void
}

export function TimelineTab({ match, canComplete, onComplete }: TimelineTabProps) {
  const [goalId, setGoalId] = useState<string | null>(null)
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
            onAsk={canComplete(event) && assistantsOf(match, event).length > 0 ? () => setGoalId(event.id) : undefined}
          />
        ))}
      </ListGroup>
      <AssistSheet
        match={match}
        goal={match.events.find(({ id }) => id === goalId)}
        onChoose={onComplete}
        onClose={() => setGoalId(null)}
      />
    </>
  )
}

function EventRow({ match, event, onAsk }: { match: ReceivedMatch; event: MatchEvent; onAsk?: () => void }) {
  const { a, b } = match.teams
  const team = event.teamId === a.id ? a : b
  const text = eventText(match, event)
  return (
    <TimelineRow
      hex={team.colorHex}
      teamName={team.name}
      minute={event.minuteS === null ? undefined : minuteLabel(event.minuteS)}
      icon={iconPath(event.type === "missed_penalty" ? "penalty" : "goal")}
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
  const team = [match.teams.a, match.teams.b].find(({ id }) => id === shown?.teamId)

  return (
    <MatchSheet isOpen={goal !== undefined} onClose={onClose}>
      {shown && team ? (
        <SheetStep title="Assistência de?" description={eventText(match, { ...shown, relatedPlayerId: null } as MatchEvent)}>
          <FieldPlayerPicker
            label="Assistência de?"
            teams={[{ ...team, players: team.players.filter(({ id }) => id !== shown.playerId) }]}
            onChoose={(playerId) => {
              onChoose(shown, playerId)
              onClose()
            }}
          />
        </SheetStep>
      ) : null}
    </MatchSheet>
  )
}
