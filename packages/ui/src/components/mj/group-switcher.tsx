import { Icon } from "@meujogo/ui/components/icon"
import { GroupCrest } from "@meujogo/ui/components/mj/group-crest"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { iconPath } from "@meujogo/ui/icons"

type SwitcherGroup = {
  id: string
  name: string
  /** O papel da pessoa no grupo, já escrito para a tela. */
  role: string
  /** Escudo do grupo; sem ele, as iniciais. */
  emblem?: string
  /** Cor do grupo e a das iniciais sobre ela; sem elas, o roxo do app. */
  color?: string
  initialsColor?: string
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
            start={<GroupCrest name={group.name} emblem={group.emblem} color={group.color} initialsColor={group.initialsColor} />}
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
