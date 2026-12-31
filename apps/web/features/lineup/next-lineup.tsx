import { useEffect, useRef, type RefObject } from "react"
import type { Session } from "@meujogo/shared"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { useOpenedSheet } from "../forms/use-opened-sheet"
import type { Pair } from "../sessions/next-match-view"
import { NextGoalkeeperSheet } from "./next-goalkeeper-sheet"
import { NextSubstitutionSheet } from "./next-substitution-sheet"

type NextLineupProps = {
  slug: string
  session: Session
  accountId: string
  /** `null` while nobody can tell which teams play. */
  pair: Pair | null
  isBusy: boolean
  /** Whether a tap can decide something now. */
  begin: () => boolean
  /** Called as a change of these teams is sent. What it gives back is called after the answer. */
  follow: (teamIds: readonly (string | null)[]) => () => void
  /** What a sheet is telling that was not saved, for when the screen has to lead to another one. */
  unsavedChangeRef: RefObject<string | null>
}

export type LineupDialogProps = Pick<NextLineupProps, "slug" | "session" | "accountId" | "begin" | "follow" | "unsavedChangeRef"> & {
  isOpen: boolean
  onClose: () => void
  finalFocus: () => HTMLElement | null
}

/** Who changes between two matches. */
export function NextLineup({ pair, isBusy, ...props }: NextLineupProps) {
  const { sheet, ...sheets } = useOpenedSheet<"substitution" | "goalkeeper">()
  const substituteRef = useRef<HTMLButtonElement>(null)
  const goalkeeperRef = useRef<HTMLButtonElement>(null)
  const canChangeGoalkeeper = pair !== null && props.session.config.goalkeeperMode !== "none"
  if (sheet?.name === "goalkeeper" && !canChangeGoalkeeper) sheets.discard()

  const { unsavedChangeRef } = props
  const isTelling = sheet?.isOpen ?? false
  useEffect(() => {
    if (!isTelling) unsavedChangeRef.current = null
  }, [isTelling, unsavedChangeRef])

  const dialog = sheet && { ...props, isOpen: sheet.isOpen, onClose: sheets.close }

  return (
    <>
      <ListGroup>
        <ListRow
          buttonRef={substituteRef}
          title="Substituir jogador"
          chevron
          disabled={isBusy}
          onClick={() => sheets.open("substitution")}
        />
        {canChangeGoalkeeper ? (
          <ListRow buttonRef={goalkeeperRef} title="Trocar goleiro" chevron disabled={isBusy} onClick={() => sheets.open("goalkeeper")} />
        ) : null}
      </ListGroup>
      {dialog && sheet.name === "substitution" ? (
        <NextSubstitutionSheet key={sheet.number} {...dialog} finalFocus={() => substituteRef.current} />
      ) : null}
      {dialog && sheet.name === "goalkeeper" && pair ? (
        <NextGoalkeeperSheet key={sheet.number} {...dialog} pair={pair} finalFocus={() => goalkeeperRef.current} />
      ) : null}
    </>
  )
}
