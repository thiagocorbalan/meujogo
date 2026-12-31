import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { Checkbox } from "@meujogo/ui/components/ui/checkbox"

type PlayerCheckRowProps = {
  name: string
  initials: string
  photo?: string
  isChecked: boolean
  /** Enquanto grava: a marca não muda e o foco continua na linha. */
  isBusy?: boolean
  onChange: (isChecked: boolean) => void
}

/** Um jogador para marcar, para dentro do `ListGroup`. A linha inteira é a área de toque. */
function PlayerCheckRow({ name, initials, photo, isChecked, isBusy = false, onChange }: PlayerCheckRowProps) {
  const nameId = React.useId()
  return (
    <li data-slot="player-check-row" className={cn("group/row", isChecked && "bg-tint-6")}>
      <label className={cn("flex min-h-16 items-center pl-4", isBusy ? "cursor-default" : "cursor-pointer")}>
        <PlayerAvatar initials={initials} photo={photo} />
        <span className="ml-3 flex min-h-[inherit] min-w-0 flex-1 items-center justify-between gap-3 border-b border-line py-3 pr-4 group-last/row:border-b-0">
          <span id={nameId} className="min-w-0 text-[15px] leading-snug font-bold wrap-anywhere text-foreground">
            {name}
          </span>
          <Checkbox aria-labelledby={nameId} checked={isChecked} readOnly={isBusy} onCheckedChange={(isMarked) => onChange(isMarked)} />
        </span>
      </label>
    </li>
  )
}

export { PlayerCheckRow }
export type { PlayerCheckRowProps }
