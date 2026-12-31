import * as React from "react"
import { iconPath } from "@meujogo/ui/icons"
import { ListGroup, ListRow, SectionTitle } from "@meujogo/ui/components/mj/list"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { Vest } from "@meujogo/ui/components/mj/vest"
import { Input } from "@meujogo/ui/components/ui/input"

type PickerPlayer = {
  id: string
  /** Como a pessoa aparece no grupo. */
  name: string
  /** Outro nome que a busca também acha, quando `name` é o apelido. */
  fullName?: string
  initials: string
  photo?: string
  /** O que ajuda a escolher, como o time, ou por que a pessoa não pode ser escolhida. */
  meta?: string
  /** A linha fica na lista, com o motivo no `meta`, e ignora o toque. */
  disabled?: boolean
}

type PickerSection = {
  title: string
  /** Cor do colete, em `#RRGGBB`, quando a seção é um time. */
  vestHex?: string
  players: readonly PickerPlayer[]
}

type PlayerPickerProps = {
  /** O que se escolhe, como "Goleiro convidado"; é só o nome acessível. */
  label: string
  /** A seção sem ninguém não aparece. */
  sections: readonly PickerSection[]
  /** Sem a busca, para poucas pessoas. */
  searchable?: boolean
  /** O texto quando não há ninguém em nenhuma seção. */
  emptyMessage: string
  onChoose: (id: string) => void
  /** Bloqueia a escolha, como durante o envio, sem tirar o foco da linha. */
  disabled?: boolean
}

/** Escolha de uma pessoa com um toque, em seções. */
function PlayerPicker({ label, sections, emptyMessage, searchable = true, onChoose, disabled = false }: PlayerPickerProps) {
  const [search, setSearch] = React.useState("")
  const isEmpty = sections.every(({ players }) => players.length === 0)
  const found = sections
    .map((section) => ({ ...section, players: section.players.filter((player) => matches(player, search)) }))
    .filter(({ players }) => players.length > 0)

  return (
    <div role="group" aria-label={label} data-slot="player-picker" className="flex flex-col gap-6">
      {isEmpty ? (
        <Message>{emptyMessage}</Message>
      ) : (
        <>
          {searchable ? (
            <Input
              type="search"
              icon={iconPath("search")}
              aria-label="Buscar jogador"
              placeholder="Buscar jogador"
              autoComplete="off"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          ) : null}
          {found.map((section) => (
            <PlayersSection key={section.title} {...section} disabled={disabled} onChoose={onChoose} />
          ))}
          {/* Always here, because a live region that arrives with its text is not read out. */}
          <div role="status" className="empty:-mt-6">
            {found.length === 0 ? <Message>Ninguém com esse nome.</Message> : null}
          </div>
        </>
      )}
    </div>
  )
}

type PlayersSectionProps = PickerSection & Required<Pick<PlayerPickerProps, "disabled" | "onChoose">>

function PlayersSection({ title, vestHex, players, disabled, onChoose }: PlayersSectionProps) {
  const titleId = React.useId()
  return (
    <div className="flex flex-col gap-2">
      <SectionTitle
        id={titleId}
        level="h3"
        title={
          <span className="flex items-center gap-2">
            {vestHex ? <Vest hex={vestHex} size="lg" /> : null}
            <span className="min-w-0 wrap-anywhere">{title}</span>
          </span>
        }
      />
      <ListGroup aria-labelledby={titleId}>
        {players.map(({ id, name, initials, photo, meta, disabled: isUnavailable }) => (
          <ListRow
            key={id}
            height="tall"
            start={<PlayerAvatar initials={initials} photo={photo} />}
            title={name}
            meta={meta}
            disabled={disabled || isUnavailable}
            onClick={() => onChoose(id)}
          />
        ))}
      </ListGroup>
    </div>
  )
}

function Message({ children }: { children: string }) {
  return <p className="py-6 text-center text-sm font-medium text-balance text-muted-foreground">{children}</p>
}

function matches({ name, fullName = "" }: PickerPlayer, search: string): boolean {
  const wanted = plain(search)
  return [name, fullName].some((text) => plain(text).includes(wanted))
}

function plain(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase()
}

export { PlayerPicker }
export type { PickerPlayer, PickerSection, PlayerPickerProps }
