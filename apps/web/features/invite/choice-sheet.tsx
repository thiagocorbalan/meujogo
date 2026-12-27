import { useState } from "react"
import type { ClaimablePlayer, PlayerPosition } from "@meujogo/shared"
import { ChoiceField } from "@meujogo/ui/components/mj/choice-field"
import { ErrorMessage } from "@meujogo/ui/components/mj/error-message"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@meujogo/ui/components/ui/sheet"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { SaveButton } from "../forms/save-button"
import { displayName, POSITION_LABELS } from "../players/player-names"
import type { Choice } from "./invite-flow"
import { sendErrorText } from "./send-error-text"

export type Candidate = { kind: "existing"; player: ClaimablePlayer } | { kind: "new" }

const POSITIONS = [
  { value: "outfield", label: POSITION_LABELS.outfield },
  { value: "goalkeeper", label: POSITION_LABELS.goalkeeper },
] as const

type ChoiceSheetProps = {
  candidate: Candidate
  initialPosition?: PlayerPosition
  isOpen: boolean
  isSending: boolean
  error: Error | null
  onClose: () => void
  onConfirm: (choice: Choice) => void
}

/** Confirms who the person is, and asks the position of who is new. */
export function ChoiceSheet({ candidate, initialPosition, isOpen, isSending, error, onClose, onConfirm }: ChoiceSheetProps) {
  const [position, setPosition] = useState(initialPosition)
  const choice: Choice | null =
    candidate.kind === "existing"
      ? { kind: "existing", playerId: candidate.player.id }
      : position
        ? { kind: "new", position }
        : null

  return (
    <Sheet open={isOpen} onOpenChange={(open) => (open || isSending ? undefined : onClose())}>
      <SheetContent
        side="bottom"
        className="mx-auto w-full max-w-2xl gap-0 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
      >
        <SheetHeader className="flex-row items-center gap-3 pr-14 wrap-anywhere">
          {candidate.kind === "existing" ? (
            <PlayerAvatar
              size={56}
              initials={initialsOf(candidate.player.name)}
              photo={candidate.player.avatarUrl ?? undefined}
            />
          ) : null}
          <div className="flex min-w-0 flex-col gap-0.5">
            <SheetTitle className="line-clamp-2">
              {candidate.kind === "existing" ? displayName(candidate.player) : "Sou novo"}
            </SheetTitle>
            <SheetDescription>
              {candidate.kind === "existing" ? playerDetail(candidate.player) : "Ainda não estou na lista"}
            </SheetDescription>
          </div>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pt-2">
          {candidate.kind === "new" ? (
            <ChoiceField
              label="Você joga na linha ou no gol?"
              options={POSITIONS}
              value={position}
              onChange={setPosition}
              disabled={isSending}
            />
          ) : null}
          {error ? <ErrorMessage>{sendErrorText(error)}</ErrorMessage> : null}
          <SaveButton isSaving={isSending} disabled={choice === null} onClick={() => choice && onConfirm(choice)}>
            {candidate.kind === "existing" ? "Sou eu, continuar" : "Continuar"}
          </SaveButton>
        </div>
      </SheetContent>
    </Sheet>
  )
}

export function playerDetail({ name, nickname, position }: ClaimablePlayer): string {
  return nickname ? `${name} · ${POSITION_LABELS[position]}` : POSITION_LABELS[position]
}
