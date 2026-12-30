import * as React from "react"
import { Icon } from "@meujogo/ui/components/icon"
import { Vest, type VestFill } from "@meujogo/ui/components/mj/vest"

type TimelineRowProps = VestFill & {
  /** Nome do time do colete, escrito embaixo do lance. */
  teamName: string
  /** Como "7'"; sem ele, o minuto não é conhecido. */
  minute?: string
  /** Path MDI do tipo do lance. */
  icon: string
  /** Como "pen", ao lado do texto. */
  mark?: string
  /** O que ainda dá para fazer com o lance, numa linha embaixo do texto. */
  action?: React.ReactNode
  /** O que aconteceu. */
  children: React.ReactNode
}

/** Um lance da partida, para dentro do `ListGroup`. */
function TimelineRow({ teamName, minute, icon, mark, action, children, ...vest }: TimelineRowProps) {
  return (
    <li data-slot="timeline-row" className="group/row flex pl-4">
      <span className="flex w-9 shrink-0 items-center self-start font-num text-lg leading-none font-bold text-ink min-h-row">
        {minute ?? (
          <>
            <span aria-hidden="true">—</span>
            <span className="sr-only">sem minuto</span>
          </>
        )}
      </span>
      <div className="ml-2 min-w-0 flex-1 border-b border-line pr-4 group-last/row:border-b-0">
        <div className="flex items-center gap-2 py-2 min-h-row">
          <Icon path={icon} className="size-[18px] shrink-0 text-ink" />
          <div className="flex min-w-0 flex-1 flex-col wrap-anywhere">
            <p className="text-[15px] leading-snug font-semibold text-foreground">
              {children}
              {mark ? (
                <span className="ml-1.5 inline-flex h-5 items-center rounded-full bg-tint-10 px-2 align-middle text-xs leading-none font-semibold text-ink">
                  {mark}
                </span>
              ) : null}
            </p>
            <p className="text-[13px] leading-snug font-medium text-muted-foreground">{teamName}</p>
          </div>
          <Vest {...vest} size="lg" />
        </div>
        {action ? <div className="-mt-2 ml-[26px] pb-1">{action}</div> : null}
      </div>
    </li>
  )
}

export { TimelineRow }
export type { TimelineRowProps }
