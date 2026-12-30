import { comparableVestName, VEST_PALETTE, type TeamIdentity } from "@meujogo/shared"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { ListGroup } from "@meujogo/ui/components/mj/list"
import { takenMessage, VestPicker } from "@meujogo/ui/components/mj/vest-picker"
import { Sheet, SheetContent, SheetFooter } from "@meujogo/ui/components/ui/sheet"
import { checkVests } from "../courts/court-draft"
import { SaveButton } from "../forms/save-button"
import { SheetStep } from "../forms/sheet-step"
import { useSettled } from "../match/ui/use-settled"
import { ChangeNotice } from "./change-notice"
import { teamNameOf, type NewTeamOffer } from "./next-match-view"
import { PlayerRow } from "./player-row"
import { SetupFailure } from "./setup-failure"
import type { NewTeamChoices } from "./use-new-team"

type NewTeamSheetProps = {
  newTeam: NewTeamChoices
  /** Whose colors are taken. */
  teams: readonly TeamIdentity[]
  /** Says whether the focus goes back to the row that opened the sheet. */
  returnFocus: () => boolean | HTMLElement | null
}

/** The first ones of the queue become a team, in the next free color or in another one. */
export function NewTeamSheet({ newTeam, teams, returnFocus }: NewTeamSheetProps) {
  const { offer, isOpen, close } = newTeam
  return (
    <Sheet open={isOpen} onOpenChange={(open) => (open ? undefined : close())}>
      <SheetContent side="bottom" finalFocus={returnFocus} className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0">
        {offer ? <NewTeamForm newTeam={newTeam} offer={offer} teams={teams} /> : null}
      </SheetContent>
    </Sheet>
  )
}

function NewTeamForm({ newTeam, offer, teams }: Pick<NewTeamSheetProps, "newTeam" | "teams"> & { offer: NewTeamOffer }) {
  const { vest, takenBy, changes, failure, isForming, chooseVest, form } = newTeam
  const { players, vestSet } = offer
  const color = vest ?? offer.vest
  const name = teamNameOf(color)
  const settled = useSettled(`${name} ${players.map(({ id }) => id).join()}`)

  return (
    <>
      <SheetStep
        title={`Formar ${name} com a fila`}
        description={`Os ${String(players.length)} primeiros da fila viram um time. Os times de agora não mudam.`}
      >
        <ChangeNotice changes={changes} />
        <ListGroup aria-label="Quem forma o time" className="shrink-0">
          {players.map((player) => (
            <PlayerRow key={player.id} player={player} />
          ))}
        </ListGroup>
        <VestPicker
          label={`Cor do ${name}`}
          vests={vestSet}
          value={color}
          otherTeams={teams.map(({ name: teamName, colorName, colorHex }) => ({
            name: teamName,
            vest: { name: colorName, hex: colorHex },
          }))}
          onChoose={chooseVest}
          addLabel="Usar outra cor"
          addHint="Vale só neste jogo."
          palette={VEST_PALETTE}
          validate={(added) => checkVests([{ ...added, isDefault: false }]).items?.[0] ?? {}}
          comparableName={comparableVestName}
          onAdd={chooseVest}
        />
      </SheetStep>
      <SheetFooter className="border-t border-line pb-[max(1rem,env(safe-area-inset-bottom))]">
        {failure ? <SetupFailure error={failure} /> : takenBy ? <ErrorMessage>{takenMessage(takenBy)}</ErrorMessage> : null}
        <SaveButton isSaving={isForming} onClick={settled(form)}>
          Formar {name}
        </SaveButton>
      </SheetFooter>
    </>
  )
}
