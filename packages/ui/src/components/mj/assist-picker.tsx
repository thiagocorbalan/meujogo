import * as React from "react"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { Vest, type VestFill } from "@meujogo/ui/components/mj/vest"

const rowClass =
  "flex min-h-12 w-full items-center gap-2 px-3 text-left text-sm leading-tight font-semibold transition-colors duration-150 outline-none hover:bg-tint-6 focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset active:bg-tint-10"

type AssistCandidate = {
  id: string
  name: string
  initials: string
  photo?: string
}

type AssistPickerProps = VestFill & {
  /** Os colegas do autor em campo, sem ele. */
  players: readonly AssistCandidate[]
  onChoose: (id: string) => void
  /** "Sem assistência". */
  onSkip: () => void
  /** Em quanto tempo o trilho esvazia. Quem fecha o passo no fim é o chamador. */
  durationMs: number
  /** Bloqueia o toque sem mudar o visual, para uma espera curta demais para se ver. */
  waiting?: boolean
}

/** Ocupa o lugar do `TeamPanel` do time que marcou, logo depois do gol. */
function AssistPicker({ players, onChoose, onSkip, durationMs, waiting, ...vest }: AssistPickerProps) {
  const titleId = React.useId()
  return (
    <section
      aria-labelledby={titleId}
      data-slot="assist-picker"
      className="min-w-0 overflow-hidden rounded-xl border border-line bg-surface"
    >
      <header className="relative flex min-h-11 items-center gap-1.5 border-b border-line px-3 py-1">
        <Vest {...vest} size="md" />
        <h3 id={titleId} className="font-body text-sm leading-tight font-bold text-foreground">
          Assistência de?
        </h3>
        <span
          aria-hidden="true"
          className="mj-drain absolute inset-x-0 -bottom-px h-0.5 origin-left bg-ink motion-reduce:hidden"
          style={{ animationDuration: `${durationMs}ms` }}
        />
      </header>
      <ul className="divide-y divide-line">
        {players.map(({ id, name, initials, photo }) => (
          <li key={id}>
            <button
              type="button"
              aria-label={`Assistência de ${name}`}
              aria-disabled={waiting || undefined}
              onClick={waiting ? undefined : () => onChoose(id)}
              className={rowClass}
            >
              <PlayerAvatar initials={initials} photo={photo} size={32} />
              <span className="line-clamp-2 min-w-0 wrap-break-word text-foreground">{name}</span>
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            aria-disabled={waiting || undefined}
            onClick={waiting ? undefined : onSkip}
            className={`${rowClass} text-ink`}
          >
            Sem assistência
          </button>
        </li>
      </ul>
    </section>
  )
}

export { AssistPicker }
export type { AssistPickerProps, AssistCandidate }
