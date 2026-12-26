import { Icon } from "@meujogo/ui/components/icon"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { iconPath } from "@meujogo/ui/icons"
import { initialsOf } from "@meujogo/ui/lib/initials"

type SwitcherGroup = {
  id: string
  name: string
  /** O papel da pessoa no grupo, já escrito para a tela. */
  role: string
  /** Escudo do grupo; sem ele, as iniciais. */
  emblem?: string
}

type GroupSwitcherProps = {
  groups: SwitcherGroup[]
  /** `id` do grupo aberto. */
  current?: string
  onSelect: (id: string) => void
  className?: string
}

/** A lista de grupos da conta; vai dentro do `Sheet` aberto pelo topo raiz. */
function GroupSwitcher({ groups, current, onSelect, className }: GroupSwitcherProps) {
  return (
    <ListGroup className={className}>
      {groups.map((group) => {
        const isCurrent = group.id === current
        return (
          <ListRow
            key={group.id}
            height="tall"
            self={isCurrent}
            start={<PlayerAvatar initials={initialsOf(group.name)} icon={iconPath("group")} photo={group.emblem} />}
            title={group.name}
            meta={group.role}
            end={isCurrent ? <Icon path={iconPath("check")} title="Grupo atual" className="size-5 text-ink" /> : null}
            onClick={() => onSelect(group.id)}
          />
        )
      })}
    </ListGroup>
  )
}

export { GroupSwitcher }
export type { GroupSwitcherProps, SwitcherGroup }
