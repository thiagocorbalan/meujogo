import { useRef, useState, type ComponentProps } from "react"
import { Button } from "@meujogo/ui/components/ui/button"
import { isStillThere } from "../application/event-change"
import type { CorrectableEvent } from "../application/event-draft"
import { CorrectEventSheet } from "./correct-event-sheet"
import { LateGoalSheet } from "./late-goal-sheet"
import type { MatchPlace } from "./match-queries"
import { TimelineTab } from "./timeline-tab"
import type { OpenMatchView } from "./use-open-match"

type CorrectableTimelineProps = Pick<ComponentProps<typeof TimelineTab>, "canComplete" | "onComplete" | "onAskingAssist"> & {
  view: OpenMatchView
  /** Who corrects, and where. Missing when nothing can be corrected. */
  corrector?: { place: MatchPlace; accountId: string }
  /** Whether the reader is the one who corrects, and still can. */
  canCorrect: boolean
  /** While a correction is on the screen, what is filled in would be lost with it. */
  onCorrecting: (isCorrecting: boolean) => void
}

/** `number` is another one each time that something opens. */
type Opened = { number: number; isOpen: boolean; event: CorrectableEvent | null }

/** The timeline, with what the admin does to the events. */
export function CorrectableTimeline({ view, corrector, canCorrect, onCorrecting, ...timeline }: CorrectableTimelineProps) {
  const { match, confirmed, unsentIds, assistsEnabled = false } = view
  const [opened, setOpened] = useState<Opened | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  function open(event: CorrectableEvent | null) {
    setOpened({ number: (opened?.number ?? 0) + 1, isOpen: true, event })
  }

  function close() {
    setOpened((current) => current && { ...current, isOpen: false })
  }

  const sheet = corrector && {
    ...corrector,
    confirmed,
    assistsEnabled,
    isOpen: opened?.isOpen ?? false,
    onClose: close,
    onHold: onCorrecting,
  }

  return (
    <div ref={ref} tabIndex={-1} role="group" aria-label="Lances da partida" className="flex flex-col gap-4 outline-none">
      <TimelineTab
        match={match}
        unsentIds={unsentIds}
        // One that the server does not have like this yet would be refused.
        canCorrect={(event) => canCorrect && isStillThere(confirmed, event)}
        onCorrect={open}
        {...timeline}
      />
      {canCorrect && match.status === "finished" ? (
        <Button variant="secondary" onClick={() => open(null)}>
          Adicionar gol esquecido
        </Button>
      ) : null}
      {sheet && opened?.event ? (
        <CorrectEventSheet key={opened.number} event={opened.event} timelineOf={() => ref.current} {...sheet} />
      ) : null}
      {sheet && opened && !opened.event ? <LateGoalSheet key={opened.number} {...sheet} /> : null}
    </div>
  )
}
