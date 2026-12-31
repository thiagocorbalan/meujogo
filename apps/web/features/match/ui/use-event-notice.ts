import { useEffect, useRef } from "react"
import { toast, toastNotice, toastUndo } from "@meujogo/ui/components/ui/sonner"
import { DOUBLE_TAP_MS } from "../../../lib/double-tap"
import type { MatchCommands } from "../application/create-match-commands"
import type { MatchCapabilities, ReceivedMatch } from "../application/match-gateway"

export type Notice = string | number

type Settled = Promise<{ isDone: boolean }>
type Told = { eventId: string; text: string; undoneText: string; icon: string }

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
  const offered = useRef<{ eventId: string; notice: Notice } | null>(null)
  const { hasLeft, dismissOnLeave } = useNoticesOfScreen(outlivesScreen)

  useEffect(() => {
    if (!offered.current || offered.current.eventId === undoableEventId) return
    toast.dismiss(offered.current.notice)
    offered.current = null
  }, [undoableEventId])

  function offerUndo({ eventId, text, undoneText, icon }: Told, settled: Settled, id?: Notice): Notice {
    if (offered.current && offered.current.eventId !== eventId) toast.dismiss(offered.current.notice)
    const options = { icon, id, settleMs: DOUBLE_TAP_MS }
    const notice = toastUndo(text, () => (told.has(notice) ? undo(eventId, undoneText, icon) : undefined), options)
    told.add(notice)
    offered.current = { eventId, notice }
    dismissOnLeave(notice)
    return dismissOnFailure(notice, settled)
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

  return { offerUndo, undo, tell }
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
