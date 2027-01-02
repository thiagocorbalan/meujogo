import { useEffect, useRef } from "react"
import { toast, toastNotice, toastUndo } from "@meujogo/ui/components/ui/sonner"
import { DOUBLE_TAP_MS } from "../../../lib/double-tap"
import type { MatchCommands } from "../application/create-match-commands"
import type { MatchCapabilities, ReceivedMatch } from "../application/match-gateway"

export type Notice = string | number

type Settled = Promise<{ isDone: boolean }>
type Told = { eventId: string; text: string; undoneText: string; icon: string }

type OfferOptions = {
  /** Of the notice that it takes the place of. */
  id?: Notice | undefined
  durationMs?: number | undefined
}

type EventNoticeOptions = {
  match: Pick<ReceivedMatch, "undoableEventId">
  submit: MatchCommands["submit"]
  capabilities: Pick<MatchCapabilities, "outlivesScreen">
}

/** Of every match, what was told as done. */
const told = new Set<Notice>()

/** For when what they tell turns out to be waiting: none of them stays, nor acts on a tap on its way out. */
export function withdrawEventNotices(): void {
  told.forEach((notice) => toast.dismiss(notice))
  told.clear()
}

/** Tells what was recorded, with a way back for as long as the event can still be undone. */
export function useEventNotice({ match: { undoableEventId }, submit, capabilities: { outlivesScreen } }: EventNoticeOptions) {
  const offered = useRef<{ told: Told; settled: Settled; notice: Notice } | null>(null)
  const { hasLeft, dismissOnLeave } = useNoticesOfScreen(outlivesScreen)

  useEffect(() => {
    if (!offered.current || offered.current.told.eventId === undoableEventId) return
    toast.dismiss(offered.current.notice)
    offered.current = null
  }, [undoableEventId])

  function offerUndo(event: Told, settled: Settled, { id, durationMs }: OfferOptions = {}): Notice {
    const { eventId, text, undoneText, icon } = event
    if (offered.current && offered.current.notice !== id) toast.dismiss(offered.current.notice)
    const options = { icon, id, duration: durationMs, settleMs: DOUBLE_TAP_MS }
    const notice = toastUndo(text, () => (told.has(notice) ? undo(eventId, undoneText, icon) : undefined), options)
    told.add(notice)
    offered.current = { told: event, settled, notice }
    dismissOnLeave(notice)
    return dismissOnFailure(notice, settled)
  }

  /** Its time starts over, once the sheet that was over it is gone. */
  function offerAgain(eventId: string): void {
    if (offered.current?.told.eventId !== eventId || !told.has(offered.current.notice)) return
    offerUndo(offered.current.told, offered.current.settled, { id: offered.current.notice })
  }

  function undo(eventId: string, undoneText: string, icon: string): void {
    // The notice can still be tapped on its way out.
    if (hasLeft()) return
    const submission = submit({ type: "undo", targetId: eventId })
    if (submission.status === "sent") tell(undoneText, icon, submission.settled)
  }

  function tell(text: string, icon: string, settled: Settled, id?: Notice): Notice {
    const notice = toastNotice(text, { icon, id })
    told.add(notice)
    dismissOnLeave(notice)
    return dismissOnFailure(notice, settled)
  }

  return { offerUndo, offerAgain, undo, tell }
}

/** Takes away the notices with the screen, when what they tell goes away with it too. */
function useNoticesOfScreen(outlivesScreen: boolean) {
  const ofScreen = useRef(new Set<Notice>())
  const hasLeft = useRef(false)

  useEffect(() => {
    const notices = ofScreen.current
    hasLeft.current = false
    return () => {
      if (outlivesScreen) return
      hasLeft.current = true
      notices.forEach((notice) => toast.dismiss(notice))
    }
  }, [outlivesScreen])

  return { hasLeft: () => hasLeft.current, dismissOnLeave: (notice: Notice) => void ofScreen.current.add(notice) }
}

function dismissOnFailure(notice: Notice, settled: Settled): Notice {
  void settled.then(({ isDone }) => (isDone ? undefined : toast.dismiss(notice)))
  return notice
}
