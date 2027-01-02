import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { PlayerPicker, type PickerSection } from "@meujogo/ui/components/mj/player-picker"

type AssistPickerProps = {
  /** O time que marcou, com os colegas do autor em campo, sem ele. Sem o time, só se pergunta se houve assistência. */
  team?: PickerSection
  onChoose: (id: string) => void
  /** Sem ela, "Sem assistência" não aparece. */
  onSkip?: () => void
  /** Em quanto tempo o trilho esvazia, quando a pergunta some sozinha. Quem fecha é o chamador. */
  durationMs?: number
}

/** O que vai dentro do sheet "Assistência de?". */
function AssistPicker({ team, onChoose, onSkip, durationMs }: AssistPickerProps) {
  return (
    <div data-slot="assist-picker" className="flex flex-col gap-4">
      {durationMs === undefined ? null : (
        <span aria-hidden="true" className="block h-1 overflow-hidden rounded-full bg-tint-10 motion-reduce:hidden">
          <span className="mj-drain block h-full origin-left bg-ink" style={{ animationDuration: `${durationMs}ms` }} />
        </span>
      )}
      {team ? (
        <PlayerPicker
          label="Assistência de?"
          sections={[team]}
          searchable={false}
          emptyMessage="Não tem ninguém em campo."
          onChoose={onChoose}
        />
      ) : null}
      {onSkip ? (
        <ListGroup>
          <ListRow title="Sem assistência" onClick={onSkip} />
        </ListGroup>
      ) : null}
    </div>
  )
}

export { AssistPicker }
export type { AssistPickerProps }
