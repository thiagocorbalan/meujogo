import { useState } from "react"
import type { FieldSide, NextMatch, TeamIdentity } from "@meujogo/shared"
import { SectionTitle } from "@meujogo/ui/components/mj/list"
import { MatchupCard } from "@meujogo/ui/components/mj/matchup-card"
import { Button } from "@meujogo/ui/components/ui/button"
import { Sheet, SheetContent } from "@meujogo/ui/components/ui/sheet"
import { SheetStep } from "../forms/sheet-step"
import { useSettled } from "../match/ui/use-settled"
import { ChangeNotice } from "./change-notice"
import { matchupText, reasonText } from "./next-match-texts"
import { teamsOf, type Pair } from "./next-match-view"
import { TeamChoice } from "./team-choice"

const SIDES = [
  { side: "a", label: "Time A" },
  { side: "b", label: "Time B" },
] as const

type NextMatchupProps = {
  next: NextMatch
  suggestion: NonNullable<NextMatch["suggestion"]>
  pair: Pair
  isSwapped: boolean
  /** Who was on the field in the last match. */
  lastTeams: readonly TeamIdentity[]
  changes: readonly string[]
  isBusy: boolean
  onPick: (side: FieldSide, teamId: string) => void
}

/** Who plays next, and why. With a team to choose from, who runs the game can put it in. */
export function NextMatchup({ next, suggestion, pair, isSwapped, lastTeams, changes, isBusy, onPick }: NextMatchupProps) {
  const [isOpen, setIsOpen] = useState(false)
  const teams = teamsOf(next)
  const [home, away] = [pair.teamAId, pair.teamBId].map((teamId) => teams.find(({ id }) => id === teamId))
  const settled = useSettled(changes.join())
  if (!home || !away) return null

  return (
    <section className="flex flex-col gap-2">
      <SectionTitle title="Sugestão" />
      <MatchupCard
        home={{ hex: home.colorHex, name: home.colorName }}
        away={{ hex: away.colorHex, name: away.colorName }}
        rule={isSwapped ? `Sugestão: ${matchupText(suggestion)}` : reasonText(suggestion, lastTeams)}
        action={
          teams.length > 2 ? (
            <Button variant="ghost" disabled={isBusy} focusableWhenDisabled onClick={() => setIsOpen(true)}>
              Trocar times
            </Button>
          ) : undefined
        }
      />
      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent side="bottom" className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0">
          <SheetStep title="Trocar times" description={`Sugestão: ${matchupText(suggestion)}`}>
            <ChangeNotice changes={changes} />
            {SIDES.map(({ side, label }) => (
              <TeamChoice
                key={side}
                label={label}
                teams={teams}
                value={side === "a" ? pair.teamAId : pair.teamBId}
                isBusy={isBusy}
                // There is always a team on each side: a tap on the one that is there changes nothing.
                onChange={settled((teamId: string | null) => {
                  if (teamId) onPick(side, teamId)
                })}
              />
            ))}
          </SheetStep>
        </SheetContent>
      </Sheet>
    </section>
  )
}
