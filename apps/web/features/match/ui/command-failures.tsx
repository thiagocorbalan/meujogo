import { Icon } from "@meujogo/ui/components/icon"
import { Button } from "@meujogo/ui/components/ui/button"
import { iconPath } from "@meujogo/ui/icons"
import { SaveFailure } from "../../courts/save-failure"
import type { CommandFailure } from "./use-open-match"

/** Follows the page, because the row that was tapped can be far from the top. */
export function CommandFailures({ failures }: { failures: readonly CommandFailure[] }) {
  if (failures.length === 0) return null
  return (
    <ul className="sticky top-2 z-20 flex max-h-[40dvh] flex-col divide-y divide-line overflow-y-auto rounded-xl border border-line bg-surface">
      {failures.map(({ key, text, error, dismiss }) => (
        <li key={key} className="flex items-start gap-2 py-1 pr-1 pl-3">
          <div className="flex min-w-0 flex-1 flex-col gap-2 py-2.5">
            <SaveFailure error={error} context={text} />
          </div>
          <Button variant="ghost" size="icon" aria-label={`Fechar aviso: ${text}`} onClick={dismiss}>
            <Icon path={iconPath("close")} />
          </Button>
        </li>
      ))}
    </ul>
  )
}
