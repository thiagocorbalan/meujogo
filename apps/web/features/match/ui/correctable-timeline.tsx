import { useId, useRef, useState, type ComponentProps } from "react"
import { SettledArea } from "../../../lib/settled-area"
import { SaveButton } from "../../forms/save-button"
import { isOfLineup } from "../application/command-of"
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
  /** Why nothing can be corrected for now. */
  blockedReason: string | undefined
  /** While a correction is on the screen, what is filled in would be lost with it. */
  onCorrecting: (isCorrecting: boolean) => void
}

/** `number` is another one each time that something opens. */
type Opened = { number: number; isOpen: boolean; event: CorrectableEvent | null }

/** The timeline, with what the admin does to the events. */
export function CorrectableTimeline({ view, corrector, canCorrect, blockedReason, onCorrecting, ...timeline }: CorrectableTimelineProps) {
  const { match, confirmed, unsentIds, assistsEnabled = false } = view
  const [opened, setOpened] = useState<Opened | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const reasonId = useId()
  // One that the server does not have like this yet would be refused.
  const isCorrectable = (event: CorrectableEvent) => canCorrect && isStillThere(confirmed, event)
  const canAddLate = canCorrect && match.status === "finished"
  const hasWhatToCorrect = canAddLate || match.events.some((event) => !isOfLineup(event) && isCorrectable(event))
  const shownReason = hasWhatToCorrect ? blockedReason : undefined
  const blockedById = shownReason && reasonId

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
    blockedReason,
    isOpen: opened?.isOpen ?? false,
    onClose: close,
    onHold: onCorrecting,
  }

  return (
    // The reason moves the rows, and the tap would be for another one.
    <SettledArea
      content={shownReason}
      onlyAfterChange
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-label="Lances da partida"
      className="flex flex-col gap-4 outline-none"
    >
      {shownReason ? (
        <p id={reasonId} className="text-sm text-muted-foreground">
          {shownReason}
        </p>
      ) : null}
      <TimelineTab
        match={match}
        unsentIds={unsentIds}
        canCorrect={isCorrectable}
        onCorrect={open}
        blockedById={blockedById}
        {...timeline}
      />
      {canAddLate ? (
        <SaveButton variant="secondary" isSaving={false} blockedById={blockedById} onClick={() => open(null)}>
          Adicionar gol esquecido
        </SaveButton>
      ) : null}
      {sheet && opened?.event ? (
        <CorrectEventSheet key={opened.number} event={opened.event} timelineOf={() => ref.current} {...sheet} />
      ) : null}
      {sheet && opened && !opened.event ? <LateGoalSheet key={opened.number} {...sheet} /> : null}
    </SettledArea>
  )
}
