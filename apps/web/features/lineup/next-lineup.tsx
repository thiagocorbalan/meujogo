import { useRef, useState } from "react"
import type { Session } from "@meujogo/shared"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import type { Pair } from "../sessions/next-match-view"
import { NextGoalkeeperSheet } from "./next-goalkeeper-sheet"
import { NextSubstitutionSheet } from "./next-substitution-sheet"

type NextLineupProps = {
  slug: string
  session: Session
  email: string
  /** `null` while nobody can tell which teams play. */
  pair: Pair | null
  isBusy: boolean
  /** Whether a tap can decide something now. */
  begin: () => boolean
  /** Called as a change of these teams is sent. What it gives back is called after the answer. */
  follow: (teamIds: readonly (string | null)[]) => () => void
}

export type LineupDialogProps = Pick<NextLineupProps, "slug" | "session" | "email" | "begin" | "follow"> & {
  isOpen: boolean
  onClose: () => void
  finalFocus: () => HTMLElement | null
}

/** `number` is another one each time that something opens. */
type OpenedSheet = { number: number; isOpen: boolean; name: "substitution" | "goalkeeper" }

/** Who changes between two matches. */
export function NextLineup({ pair, isBusy, ...props }: NextLineupProps) {
  const [sheet, setSheet] = useState<OpenedSheet | null>(null)
  const substituteRef = useRef<HTMLButtonElement>(null)
  const goalkeeperRef = useRef<HTMLButtonElement>(null)
  const canChangeGoalkeeper = pair !== null && props.session.config.goalkeeperMode !== "none"
  if (sheet?.name === "goalkeeper" && !canChangeGoalkeeper) setSheet(null)

  const open = (name: OpenedSheet["name"]) => () =>
    setSheet((current) => ({ number: (current?.number ?? 0) + 1, isOpen: true, name }))
  const dialog = sheet && {
    ...props,
    isOpen: sheet.isOpen,
    onClose: () => setSheet((current) => current && { ...current, isOpen: false }),
  }

  return (
    <>
      <ListGroup>
        <ListRow
          buttonRef={substituteRef}
          title="Substituir jogador"
          chevron
          disabled={isBusy}
          onClick={open("substitution")}
        />
        {canChangeGoalkeeper ? (
          <ListRow buttonRef={goalkeeperRef} title="Trocar goleiro" chevron disabled={isBusy} onClick={open("goalkeeper")} />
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
