import { useState } from "react"
import { comparableVestName, VEST_PALETTE, type Vest as VenueVest } from "@meujogo/shared"
import { ListGroup, ListRow } from "@meujogo/ui/components/mj/list"
import { Vest } from "@meujogo/ui/components/mj/vest"
import { takenMessage, VestPicker } from "@meujogo/ui/components/mj/vest-picker"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"
import { checkVests } from "../courts/court-draft"
import type { SetupErrors, SetupTeam, TeamVest } from "./setup-draft"

type SetupVestsProps = {
  teams: readonly SetupTeam[]
  /** The colors of the court. */
  vestSet: readonly VenueVest[]
  isAdmin: boolean
  errors: SetupErrors["vests"]
  /** The name of the team that took the color chosen for each one. */
  taken: Readonly<Record<string, string>>
  isBusy: boolean
  onChange: (teamId: string, vest: TeamVest) => void
}

/** The color of each team, which a tap changes. */
export function SetupVests({ teams, vestSet, isAdmin, errors, taken, isBusy, onChange }: SetupVestsProps) {
  const [picking, setPicking] = useState({ teamId: "", isOpen: false })
  const team = teams.find(({ id }) => id === picking.teamId)

  function choose(vest: TeamVest) {
    setPicking({ ...picking, isOpen: false })
    onChange(picking.teamId, vest)
  }

  return (
    <div className="flex flex-col gap-2">
      <ListGroup title="Coletes de hoje">
        {teams.map(({ id, name, vest }) => (
          <ListRow
            key={id}
            height="auto"
            start={<Vest hex={vest.hex} size="lg" />}
            title={name}
            end={<span className="text-sm font-semibold text-ink">Trocar</span>}
            disabled={isBusy}
            error={errors[id] ?? (taken[id] === undefined ? undefined : takenMessage(taken[id]))}
            onClick={() => setPicking({ teamId: id, isOpen: true })}
          />
        ))}
      </ListGroup>
      <Sheet
        open={picking.isOpen && team !== undefined}
        onOpenChange={(isOpen) => setPicking({ ...picking, isOpen })}
      >
        <SheetContent side="bottom" className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0">
          <SheetHeader className="pr-14">
            <SheetTitle className="wrap-anywhere">Cor do {team?.name}</SheetTitle>
          </SheetHeader>
          <div className="min-h-0 overflow-y-auto px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            {team ? (
              <VestPicker
                label={`Cor do ${team.name}`}
                vests={vestSet}
                value={team.vest}
                otherTeams={teams.filter(({ id }) => id !== team.id)}
                onChoose={(color) => choose({ ...color, addToVenue: false })}
                addLabel={isAdmin ? "Adicionar cor à quadra" : "Usar outra cor"}
                addHint={isAdmin ? undefined : "Vale só neste jogo."}
                palette={VEST_PALETTE}
                validate={(color) => checkVests([{ ...color, isDefault: false }]).items?.[0] ?? {}}
                comparableName={comparableVestName}
                onAdd={(color) => choose({ ...color, addToVenue: isAdmin })}
              />
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
