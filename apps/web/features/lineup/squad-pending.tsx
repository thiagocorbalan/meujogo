import { Skeleton } from "@meujogo/ui/components/ui/skeleton"
import { AccountChangedError } from "../../lib/account-errors"
import { errorText, isSessionOver } from "../../lib/api-client"
import { SaveFailure } from "../courts/save-failure"
import { SheetStep } from "../forms/sheet-step"
import { LoadError } from "../group-shell/load-error"
import type { SquadReading } from "./use-squad-reading"

/** In the place of the people, who are not read yet or could not be. */
export function SquadPending({ title, reading: { error, retry } }: { title: string; reading: SquadReading }) {
  return (
    <SheetStep title={title}>
      {isSessionOver(error) || error instanceof AccountChangedError ? (
        <SaveFailure error={error} />
      ) : error ? (
        <LoadError reason={errorText(error)} onRetry={retry} />
      ) : (
        <div role="status" aria-label="Carregando os jogadores" className="flex flex-col gap-3">
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
        </div>
      )}
    </SheetStep>
  )
}
