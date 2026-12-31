import { useEffect, useRef, type RefObject } from "react"
import { useRouter } from "next/navigation"
import type { GroupRole } from "@meujogo/shared"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { Button } from "@meujogo/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@meujogo/ui/components/ui/dialog"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { useQuery } from "@tanstack/react-query"
import { useSettled } from "../../lib/use-settled"
import { isAdminRole } from "../group-shell/roles"
import { displayName } from "../players/player-names"
import { statusOf } from "../players/player-queries"
import { unratedPlayersQuery, useClosingOutcome } from "./closing-queries"
import { unratedTitle } from "./closing-texts"
import { lastSessionRatingsPath } from "./session-paths"

const SHOWN_NAMES = 3
const RETRY_MS = 10_000

type UnratedReminderProps = {
  slug: string
  sessionId: string
  role: GroupRole
  /** What takes the focus of who closed the session. */
  outcomeRef: RefObject<HTMLElement | null>
}

/** Over the result, once, for who has just closed the session and can rate the players. */
export function UnratedReminder({ slug, sessionId, role, outcomeRef }: UnratedReminderProps) {
  const router = useRouter()
  const popupRef = useRef<HTMLDivElement>(null)
  const { outcome, settle } = useClosingOutcome(sessionId)
  // Over a closed session, a try in doubt is taken as the one that closed it.
  const isDue = outcome !== "settled"
  const canRate = isAdminRole(role)
  const { data, error, isSuccess } = useQuery({
    ...unratedPlayersQuery(slug, sessionId),
    enabled: isDue && canRate,
    refetchInterval: ({ state }) => (state.error && !isRefused(state.error) ? RETRY_MS : false),
  })
  const players = data?.players ?? []
  const isOpen = isDue && canRate && players.length > 0
  const hasNobody = !canRate || isRefused(error) || (isSuccess && players.length === 0)
  const settled = useSettled(String(isOpen))
  const hiddenCount = players.length - SHOWN_NAMES

  useEffect(() => {
    if (!isDue) return
    // The button that closed the session was on another screen.
    if (document.activeElement === document.body) outcomeRef.current?.focus({ preventScroll: true })
    if (hasNobody) settle()
  })

  function rate() {
    settle()
    router.push(lastSessionRatingsPath(slug, sessionId))
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => (open ? undefined : settled(settle)())}>
      <DialogContent ref={popupRef} showCloseButton={false} initialFocus={popupRef} finalFocus={outcomeRef}>
        <DialogHeader>
          <DialogTitle>{unratedTitle(players.length)}</DialogTitle>
          <DialogDescription>Avaliar ajuda o próximo sorteio a sair equilibrado.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <ListGroup aria-label="Sem avaliação">
            {players.slice(0, SHOWN_NAMES).map((player) => (
              <ListRow
                key={player.id}
                start={<PlayerAvatar initials={initialsOf(displayName(player))} photo={player.avatarUrl ?? undefined} />}
                title={displayName(player)}
              />
            ))}
          </ListGroup>
          {hiddenCount > 0 ? (
            <p className="px-4 font-num text-base font-semibold text-muted-foreground">+{hiddenCount}</p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={settled(settle)}>
            Depois
          </Button>
          <Button onClick={settled(rate)}>Avaliar agora</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Asking again would get the same answer. */
function isRefused(error: Error | null): boolean {
  return [401, 403, 404].includes(statusOf(error) ?? 0)
}
