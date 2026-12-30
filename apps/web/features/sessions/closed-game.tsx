import { useEffect, useRef } from "react"
import Link from "next/link"
import { buttonVariants } from "@meujogo/ui/components/ui/button"
import { EmptyScreen } from "../group-shell/empty-screen"
import { focusTitle } from "../navigation/focus-title"

type ClosedGameProps = {
  title: string
  /** For a control that the title describes. */
  titleId?: string
  gamePath: string
}

/** Says why there is nothing to do on this screen, and leads to the game. */
export function ClosedGame({ title, titleId, gamePath }: ClosedGameProps) {
  return (
    <EmptyScreen
      title={title}
      titleId={titleId}
      action={
        <Link href={gamePath} replace className={buttonVariants()}>
          Abrir o jogo
        </Link>
      }
    />
  )
}

/** The button that found out that the game started leaves the screen, and would take the focus with it. */
export function useTitleFocusWhenOver(isOver: boolean): void {
  const wasOver = useRef(isOver)

  useEffect(() => {
    if (isOver && !wasOver.current && document.activeElement === document.body) focusTitle()
    wasOver.current = isOver
  }, [isOver])
}
