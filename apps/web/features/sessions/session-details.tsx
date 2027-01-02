import type { Session } from "@meujogo/shared"
import { DetailList, DetailRow } from "@meujogo/ui/components/mj/detail-list"
import { Disclosure } from "@meujogo/ui/components/mj/disclosure"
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
import { matchDurationOf } from "./match-duration"

const TITLE = "Configuração do jogo"

type SessionDetailsProps = {
  session: Session
  /** Behind its title, for a screen about something else. */
  isCollapsed?: boolean
}

export function SessionDetails({ session, isCollapsed = false }: SessionDetailsProps) {
  const settings = <CopiedSettings session={session} />
  if (isCollapsed) return <Disclosure title={TITLE}>{settings}</Disclosure>
  return (
    <section className="flex flex-col gap-2">
      <SectionTitle title={TITLE} />
      {settings}
    </section>
  )
}

/** What the game copied from the settings of the group, which may have changed since. */
function CopiedSettings({ session: { matchFormat, plannedMatches, ...session } }: { session: Session }) {
  const config = { ...session.config, matchDurationMin: matchDurationOf(matchFormat, session.config) }
  const numberRow = (field: NumberSetting, label = NUMBER_LABELS[field].label) => (
    <DetailRow label={label} isNumber>
      {config[field]}
      {NUMBER_LABELS[field].unit}
    </DetailRow>
  )

  return (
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
  )
}
