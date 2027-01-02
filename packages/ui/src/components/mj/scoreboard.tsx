import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { Vest, vanishesOnHero, type VestFill } from "@meujogo/ui/components/mj/vest"

type ScorerGoal = {
  /** Como "7'"; sem ele, o minuto não é conhecido. */
  minute?: string | undefined
  /** Como "pen", ao lado do minuto. */
  mark?: string | undefined
}

type Scorer = { id: string; name: string; goals: readonly ScorerGoal[] }

type ScoreboardTeam = VestFill & {
  name: string
  goals: number
  /** Uma linha por jogador: "Guga 2', 7'", "Rafa 5' pen". */
  scorers?: readonly Scorer[]
}

type ScoreboardProps = Omit<React.ComponentProps<"div">, "children"> & {
  home: ScoreboardTeam
  away: ScoreboardTeam
  /** O toque no "+N", que só existe quando os autores não cabem. */
  onShowScorers: () => void
}

type ScoreboardSideProps = { vest: VestFill; name: string; scorers?: readonly Scorer[]; onShowScorers: () => void }

function ScoreboardSide({ vest, name, scorers = [], onShowScorers }: ScoreboardSideProps) {
  return (
    <div className="flex min-w-0 flex-col items-center text-center">
      <span className={cn("mb-2 flex size-[72px] items-center justify-center rounded-full", vanishesOnHero(vest) ? "bg-white" : "bg-on-hero-12")}>
        <Vest {...vest} size="scoreboard" outlined={false} />
      </span>
      <span className="w-full text-sm leading-tight font-semibold text-balance wrap-break-word text-white">{name}</span>
      <ScorerList teamName={name} scorers={scorers} onShowAll={onShowScorers} />
    </div>
  )
}

const MAX_SCORERS = 3

type ScorerListProps = { teamName: string; scorers: readonly Scorer[]; onShowAll: () => void }

/** Ocupa a altura de três linhas com qualquer número de gols, para a tela não crescer durante a partida. */
function ScorerList({ teamName, scorers, onShowAll }: ScorerListProps) {
  const shown = scorers.slice(0, MAX_SCORERS)
  const hiddenCount = scorers.length - shown.length
  return (
    <div data-slot="scorers" className="relative mt-1 h-12 w-full text-xs/4 font-medium text-white/75">
      {shown.length > 0 ? (
        <ul aria-label={`Gols do ${teamName}`}>
          {shown.map((scorer, index) => (
            <li key={scorer.id} className="flex justify-center gap-1">
              <span className="min-w-0 truncate">
                <ScorerText {...scorer} />
              </span>
              {hiddenCount > 0 && index === shown.length - 1 ? (
                <span aria-hidden="true" className="shrink-0 rounded-full bg-on-hero-14 px-1.5 font-num font-bold text-white">
                  +{hiddenCount}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {hiddenCount > 0 ? (
        <button
          type="button"
          aria-label={`Mais ${hiddenCount} ${hiddenCount === 1 ? "autor" : "autores"} de gols do ${teamName}, ver na linha do tempo`}
          onClick={onShowAll}
          className="absolute inset-0 rounded-md outline-none transition-colors duration-150 hover:bg-white/8 focus-visible:ring-3 focus-visible:ring-ring active:bg-white/14"
        />
      ) : null}
    </div>
  )
}

function ScorerText({ name, goals }: Scorer) {
  const isOnlyGoal = goals.length === 1
  return (
    <>
      {name}
      {goals.map(({ minute, mark }, index) => (
        <React.Fragment key={index}>
          {index > 0 ? "," : null}
          {minute ? ` ${minute}` : isOnlyGoal ? null : <UnknownMinute />}
          {mark ? ` ${mark}` : null}
        </React.Fragment>
      ))}
    </>
  )
}

function UnknownMinute() {
  return (
    <>
      {" "}
      <span aria-hidden="true">—</span>
      <span className="sr-only">sem minuto</span>
    </>
  )
}

/**
 * O meio tem a largura do maior placar, "99 × 99": se ela mudasse com os algarismos, um nome quebraria ou não a linha
 * e a tela pularia a cada gol.
 */
const COLUMNS = "grid-cols-[minmax(0,1fr)_150px_minmax(0,1fr)] max-[379px]:grid-cols-[minmax(0,1fr)_128px_minmax(0,1fr)]"

/** Placar da partida, para dentro do `ImmersiveBlock`. */
function Scoreboard({ home, away, onShowScorers, className, ...props }: ScoreboardProps) {
  const { name: homeName, goals: homeGoals, scorers: homeScorers, ...homeVest } = home
  const { name: awayName, goals: awayGoals, scorers: awayScorers, ...awayVest } = away
  const isWide = homeGoals > 9 || awayGoals > 9
  return (
    <div data-slot="scoreboard" className={cn("grid items-start", COLUMNS, className)} {...props}>
      <ScoreboardSide vest={homeVest} name={homeName} scorers={homeScorers} onShowScorers={onShowScorers} />
      <p
        aria-label={`${homeName} ${homeGoals}, ${awayName} ${awayGoals}`}
        className={cn(
          "text-center font-num leading-none font-bold tracking-tight whitespace-nowrap text-white",
          isWide ? "pt-4 text-[48px] max-[379px]:pt-5 max-[379px]:text-[40px]" : "pt-2 text-[64px] max-[379px]:pt-3 max-[379px]:text-[56px]"
        )}
      >
        {homeGoals} × {awayGoals}
      </p>
      <ScoreboardSide vest={awayVest} name={awayName} scorers={awayScorers} onShowScorers={onShowScorers} />
    </div>
  )
}

export { Scoreboard }
export type { ScoreboardProps, ScoreboardTeam, Scorer }
