import type { Session } from "@meujogo/shared"
import { DetailList, DetailRow } from "@meujogo/ui/components/mj/detail-list"
import { SectionTitle } from "@meujogo/ui/components/mj/list"
import type { NumberSetting } from "../settings/settings-draft"
import {
  DRAW_MODES,
  GOALKEEPER_MODES,
  LEFTOVER_POLICIES,
  NUMBER_LABELS,
  onOrOff,
  optionLabel,
  ROTATION_MODES,
  SETTING_LABELS,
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
          numberRow("changeoverMin", SETTING_LABELS.changeover)
        ) : (
          <DetailRow label={SETTING_LABELS.changeover}>{onOrOff(false)}</DetailRow>
        )}
        {numberRow("fieldPlayersPerTeam")}
        {numberRow("maxTeams")}
        <DetailRow label={SETTING_LABELS.goalkeeperMode}>{optionLabel(GOALKEEPER_MODES, config.goalkeeperMode)}</DetailRow>
        <DetailRow label={SETTING_LABELS.rotationMode}>{optionLabel(ROTATION_MODES, config.rotationMode)}</DetailRow>
        <DetailRow label={SETTING_LABELS.leftoverPolicy}>{optionLabel(LEFTOVER_POLICIES, config.leftoverPolicy)}</DetailRow>
        <DetailRow label="Modo do sorteio">{optionLabel(DRAW_MODES, config.drawMode)}</DetailRow>
        <DetailRow label={SETTING_LABELS.assistsEnabled}>{onOrOff(config.assistsEnabled)}</DetailRow>
        {numberRow("eloKFactor")}
      </DetailList>
    </section>
  )
}
