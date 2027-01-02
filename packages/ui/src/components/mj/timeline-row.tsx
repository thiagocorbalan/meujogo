import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { Icon } from "@meujogo/ui/components/icon"
import { iconPath } from "@meujogo/ui/icons"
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
  /** Ainda não chegou ao servidor. */
  isPending?: boolean
  /** O que ainda dá para fazer com o lance, numa linha embaixo do texto. */
  action?: React.ReactNode
  /** O que aconteceu. */
  children: React.ReactNode
  /** O toque na linha, fora da `action`. */
  onOpen?: () => void
  /** Nome acessível do toque, que diz também qual é o lance. */
  openLabel?: string
  /** O id do texto na tela que diz por que o lance não abre agora. Bloqueia o toque sem tirar o foco. */
  blockedById?: string
}

/** Um lance da partida, para dentro do `ListGroup`. */
function TimelineRow({ teamName, minute, icon, mark, isPending, action, onOpen, openLabel, blockedById, children, ...vest }: TimelineRowProps) {
  return (
    <li data-slot="timeline-row" className="group/row relative flex pl-4">
      {onOpen ? (
        <button
          type="button"
          aria-label={openLabel}
          aria-disabled={blockedById ? true : undefined}
          aria-describedby={blockedById}
          onClick={blockedById ? undefined : onOpen}
          className="absolute inset-0 transition-colors duration-150 outline-none group-first/row:rounded-t-xl group-last/row:rounded-b-xl not-aria-disabled:hover:bg-tint-6 aria-disabled:cursor-default focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
        />
      ) : null}
      <span className="pointer-events-none relative flex w-9 shrink-0 items-center self-start font-num text-lg leading-none font-bold text-ink min-h-row">
        {minute ?? (
          <>
            <span aria-hidden="true">—</span>
            <span className="sr-only">sem minuto</span>
          </>
        )}
      </span>
      <div className="pointer-events-none relative ml-2 min-w-0 flex-1 border-b border-line pr-4 group-last/row:border-b-0">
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
          {isPending ? <Icon path={iconPath("syncing")} title="Ainda não enviado" className="size-5 shrink-0 text-muted-foreground" /> : null}
          <Vest {...vest} size="lg" />
          {onOpen ? <Icon path={iconPath("next")} className={cn("size-5 shrink-0 text-muted-foreground", blockedById && "opacity-45")} /> : null}
        </div>
        {action ? <div className="pointer-events-auto -mt-2 ml-[26px] w-fit pb-1">{action}</div> : null}
      </div>
    </li>
  )
}

export { TimelineRow }
export type { TimelineRowProps }
