import type { Session } from "@meujogo/shared"
import { DetailList, DetailRow } from "@meujogo/ui/components/mj/detail-list"
import { SectionTitle } from "@meujogo/ui/components/mj/list"
import type { NumberSetting } from "../settings/settings-draft"
import {
  DRAW_MODES,
  GOALKEEPER_MODES,
  LEFTOVER_POLICIES,
  NUMBER_LABELS,
  optionLabel,
  ROTATION_MODES,
} from "../settings/settings-labels"

/** What the game copied from the settings of the group, which may have changed since. */
export function SessionDetails({ session: { plannedMatches, config } }: { session: Session }) {
  const numberRow = (field: NumberSetting, label = NUMBER_LABELS[field].label) => (
    <DetailRow label={label} isNumber>
      {config[field]}
      {NUMBER_LABELS[field].unit}
    </DetailRow>
  )

  return (
    <section className="flex flex-col gap-2">
      <SectionTitle title="Configuração do jogo" />
      <DetailList>
        <DetailRow label="Partidas planejadas" isNumber>
          {plannedMatches}
        </DetailRow>
        {numberRow("sessionDurationMin")}
        {numberRow("matchDurationMin")}
        {config.changeoverEnabled ? (
          numberRow("changeoverMin", "Tempo de troca")
        ) : (
          <DetailRow label="Tempo de troca">Desligado</DetailRow>
        )}
        {numberRow("fieldPlayersPerTeam")}
        {numberRow("maxTeams")}
        <DetailRow label="Como funciona o gol">{optionLabel(GOALKEEPER_MODES, config.goalkeeperMode)}</DetailRow>
        <DetailRow label="Quem fica depois da 2ª partida">{optionLabel(ROTATION_MODES, config.rotationMode)}</DetailRow>
        <DetailRow label="Quem sobra">{optionLabel(LEFTOVER_POLICIES, config.leftoverPolicy)}</DetailRow>
        <DetailRow label="Modo do sorteio">{optionLabel(DRAW_MODES, config.drawMode)}</DetailRow>
        <DetailRow label="Marcar assistência">{config.assistsEnabled ? "Ligado" : "Desligado"}</DetailRow>
        {numberRow("eloKFactor")}
      </DetailList>
    </section>
  )
}
