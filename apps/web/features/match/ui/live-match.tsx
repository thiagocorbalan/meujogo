import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react"
import type { GroupSummary } from "@meujogo/shared"
import { ConnectionStatus } from "@meujogo/ui/components/mj/connection-status"
import { ImmersiveSheet } from "@meujogo/ui/components/mj/header"
import { BehindModals } from "../../../lib/behind-modals"
import { deviceMoment } from "../../../lib/device-clock"
import { SettledArea } from "../../../lib/settled-area"
import type { ConnectionView } from "../../connection/connection-view"
import { useOpenedSheet } from "../../forms/use-opened-sheet"
import { isAdminRole } from "../../group-shell/roles"
import { useAddressTab } from "../../navigation/use-address-tab"
import { TIEBREAK_TEXT } from "../../sessions/next-match-texts"
import { isOperatorRole } from "../../sessions/session-roles"
import { canCompleteAssist } from "../application/can-complete-assist"
import type { InSession, OnItsOwn } from "../application/match-gateway"
import { openPauseOf } from "../application/match-time"
import { CorrectableTimeline } from "./correctable-timeline"
import { FinishMatch } from "./finish-match"
import { GoalkeeperSheet, SubstitutionSheet } from "./lineup-sheets"
import type { MatchPlace } from "./match-queries"
import { MatchTabs, type MatchTab } from "./match-tabs"
import { MatchHeader, MatchMenu, MatchTop } from "./match-top"
import { NightPending } from "./night-pending"
import { ScoreTab } from "./score-tab"
import { TableTab } from "./table-tab"
import type { OpenMatchView, OpenNight } from "./use-open-match"
import { useScoring } from "./use-scoring"

type LiveMatchProps = {
  group: GroupSummary
  /** Where the back button leads when the match was opened by its address. */
  parentPath: string
  /** There is something open that leaving would throw away. */
  onHold?: (isHeld: boolean) => void
  /** The person confirmed the end, which is about to be sent. */
  onFinish?: () => void
  /** What takes the focus when the end asks something else. */
  outcomeRef?: RefObject<HTMLElement | null>
  /** What comes after the match, for who only watches. */
  next?: ReactNode
  /** What there is to do once the match is over. */
  outcome: ReactNode
  /** Over the match. */
  children?: ReactNode
} & (
  | {
      view: OpenMatchView<InSession>
      /** Where the match is, who opened it, and how the connection to it is. */
      source: { place: MatchPlace; accountId: string; night: OpenNight; connection: ConnectionView }
    }
  | { view: OpenMatchView<OnItsOwn>; source?: undefined }
)

/** The match on the screen, whoever keeps it. */
export function LiveMatch({
  group: { slug, name, role },
  view,
  parentPath,
  source,
  onHold,
  onFinish,
  outcomeRef,
  next,
  outcome,
  children,
}: LiveMatchProps) {
  const { match, assistsEnabled, sessionStatus, capabilities, submit } = view
  const scoring = useScoring(view)
  const isOperator = isOperatorRole(role)
  const isOperated = isOperator && match.status === "in_progress"
  const [isCorrecting, setIsCorrecting] = useState(false)
  const [isAskingAssist, setIsAskingAssist] = useState(false)
  const night = isOperated ? source?.night.data : undefined
  const { sheet, ...sheets } = useOpenedSheet<"substitution" | "goalkeeper">()
  if (sheet && !night) sheets.discard()
  const menuRef = useRef<HTMLButtonElement>(null)
  const isHeld = isCorrecting || isAskingAssist || (sheet?.isOpen ?? false)
  const table = source ? <TableTab slug={slug} role={role} match={match} night={source.night} /> : null
  const others = table ? (["timeline", "table"] as const) : (["timeline"] as const)
  const { tab, open } = useAddressTab<MatchTab>(isOperated ? ["score", ...others] : others)
  const timelineRef = useRef<HTMLButtonElement>(null)
  const showScorers = () => {
    open("timeline")
    timelineRef.current?.focus()
  }
  const toggleClock = () => submit({ type: openPauseOf(match) ? "resume" : "pause" })

  useEffect(() => onHold?.(isHeld), [onHold, isHeld])

  const finish: typeof submit = (...asked) => {
    onFinish?.()
    return submit(...asked)
  }

  const header = (
    <MatchHeader
      groupName={name}
      parentPath={parentPath}
      number={match.number}
      session={source?.night.data}
      action={isOperator && source ? (
        <MatchMenu
          sessionPath={parentPath}
          onSubstitute={night ? () => sheets.open("substitution") : undefined}
          onChangeGoalkeeper={
            night && night.config.goalkeeperMode !== "none" ? () => sheets.open("goalkeeper") : undefined
          }
          triggerRef={menuRef}
        />
      ) : undefined}
    />
  )
  const timeline = (
    <CorrectableTimeline
      view={view}
      corrector={source}
      onCorrecting={setIsCorrecting}
      onAskingAssist={setIsAskingAssist}
      canCorrect={capabilities.corrections && isAdminRole(role) && sessionStatus === "in_progress"}
      blockedReason={source?.connection.correctingBlock}
      canComplete={(event) =>
        canCompleteAssist(event, {
          match,
          moment: deviceMoment(),
          assistsEnabled,
          sessionStatus,
          reader: { isAdmin: isAdminRole(role), isOperator },
        })
      }
      onComplete={({ id, playerId }, assistPlayerId) =>
        scoring.completeAssist({ goalEventId: id, scorerId: playerId }, assistPlayerId)
      }
    />
  )
  const score =
    assistsEnabled === undefined && source ? (
      <NightPending night={source.night} label="Carregando os times" />
    ) : (
      <ScoreTab match={match} scoring={scoring} />
    )

  const LineupSheet = sheet?.name === "goalkeeper" ? GoalkeeperSheet : SubstitutionSheet

  return (
    <BehindModals>
      <MatchFrame
        top={
          <MatchTop
            match={match}
            header={header}
            onToggleClock={isOperated ? toggleClock : undefined}
            onShowScorers={showScorers}
          />
        }
      >
        {source ? <ConnectionStatus {...source.connection.band} /> : null}
        {match.status === "awaiting_tiebreak" && !isOperator ? (
          <p role="status" className="text-center text-sm font-medium text-muted-foreground">
            {TIEBREAK_TEXT}
          </p>
        ) : null}
        {next}
        {/* The band moves the players, and the tap would be for another one. */}
        <SettledArea content={source?.connection.bandSize} onlyAfterChange className="flex flex-col gap-4">
          <MatchTabs
            tab={tab}
            onOpen={open}
            timelineRef={timelineRef}
            panels={{
              ...(isOperated ? { score } : {}),
              timeline,
              ...(table ? { table } : {}),
            }}
          />
        </SettledArea>
        {match.status === "finished" ? outcome : null}
        {isOperator ? (
          // Its question outlives the tab, which goes away with the end of the match.
          <div hidden={tab !== "score"}>
            <FinishMatch slug={slug} role={role} match={match} submit={finish} closingBlock={source?.connection.closingBlock} outcomeRef={outcomeRef} />
          </div>
        ) : null}
        {sheet && night && source ? (
          <LineupSheet
            key={sheet.number}
            isOpen={sheet.isOpen}
            place={source.place}
            accountId={source.accountId}
            match={match}
            teams={night.teams}
            squad={view.squad}
            onChange={scoring.record}
            onClose={sheets.close}
            finalFocus={() => menuRef.current}
          />
        ) : null}
        {children}
      </MatchFrame>
    </BehindModals>
  )
}

export function MatchFrame({ top, children }: { top: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-2xl flex-col bg-surface">
      {top}
      <ImmersiveSheet className="flex-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{children}</ImmersiveSheet>
    </main>
  )
}
