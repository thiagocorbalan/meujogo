import { useEffect, useState } from "react"
import { comparableVestName, type NextMatch, type VestColor } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQueryClient } from "@tanstack/react-query"
import { codeOf, errorText } from "../../lib/api-client"
import { useFormTeam } from "./next-match-queries"
import { teamsOf } from "./next-match-view"
import { isSavingSession } from "./session-queries"
import type { OwnWrite } from "./use-next-match"

export type NewTeamOffer = NonNullable<NextMatch["newTeam"]>

/** The team can no longer be formed as it was offered. */
const OFFER_GONE_CODES: readonly (string | null)[] = [
  "team_already_formed",
  "team_limit_reached",
  "queue_too_short",
  "match_limit_reached",
  "invalid_transition",
]
const ALREADY_FORMED_TEXT = "Outra pessoa já formou esse time."
const QUEUE_TOO_SHORT_TEXT = "A fila ainda não completa um time."

type NewTeamOptions = { slug: string; sessionId: string; email: string; next: NextMatch; ownWrite: OwnWrite }

/** The team that the queue can form. The one that is asked for is the one that was offered when the sheet opened. */
export function useNewTeam({ slug, sessionId, email, next, ownWrite }: NewTeamOptions) {
  const queryClient = useQueryClient()
  const forming = useFormTeam(slug, sessionId, email)
  const { newTeam } = next
  const teams = teamsOf(next)
  const [chosenVest, setChosenVest] = useState<VestColor | null>(null)
  /** Of the offer that is open. */
  const [position, setPosition] = useState<number | null>(null)
  /** Until the screen is drawn with what forming the team changed. */
  const [isForming, setIsForming] = useState(false)
  const [shown, setShown] = useState(newTeam)
  /** The last offer that went away while it was open, on another device. */
  const [lost, setLost] = useState<{ text: string } | null>(null)

  const isOffered = newTeam !== null && newTeam.position === position
  if (isOffered && !isForming && shown !== newTeam) setShown(newTeam)
  if (position !== null && !isOffered && !isForming) {
    setPosition(null)
    setLost({ text: newTeam || teams.length >= position ? ALREADY_FORMED_TEXT : QUEUE_TOO_SHORT_TEXT })
  }
  const owner = isForming ? undefined : chosenVest && teams.find((team) => isSameVest(chosenVest, team))
  const vest = owner ? null : chosenVest

  useEffect(() => {
    if (lost) toast.error(lost.text)
  }, [lost])

  function open() {
    if (!newTeam) return
    forming.reset()
    setShown(newTeam)
    setPosition(newTeam.position)
  }

  function close() {
    if (!isForming) setPosition(null)
  }

  function chooseVest(color: VestColor) {
    if (isSavingSession(queryClient, slug)) return
    forming.reset()
    setChosenVest(color)
  }

  function form() {
    if (!shown || position === null || isSavingSession(queryClient, slug)) return
    const { name, hex } = vest ?? shown.vest
    setIsForming(true)
    ownWrite.begin()
    forming.mutate(
      { vest: { name, hex }, position },
      {
        onSuccess: (now) => {
          setPosition(null)
          setChosenVest(null)
          setShown({ ...shown, vest: { name, hex } })
          toast.success(formedText({ name, hex }, now))
        },
        onError: (error) => {
          if (!OFFER_GONE_CODES.includes(codeOf(error))) return
          setPosition(null)
          toast.error(errorText(error))
        },
        onSettled: () => {
          setIsForming(false)
          ownWrite.end()
        },
      }
    )
  }

  return {
    /** Stays on the way out. */
    offer: shown,
    isOpen: position !== null,
    vest: vest ?? shown?.vest ?? null,
    /** Whose the color chosen here became, on another device. */
    takenBy: owner ? owner.name : null,
    hasChosenVest: vest !== null,
    failure: forming.error,
    isForming,
    open,
    close,
    chooseVest,
    form,
  }
}

export type NewTeamChoices = ReturnType<typeof useNewTeam>

/** Tells who plays first, when the new team waits. */
function formedText(vest: VestColor, { waitingTeams }: NextMatch): string {
  const place = waitingTeams.findIndex((team) => isSameVest(vest, team))
  const before = waitingTeams[place - 1]
  return `${teamNameOf(vest)} formado.${before ? ` Joga depois do ${before.name}.` : ""}`
}

function isSameVest(vest: VestColor, { colorName, colorHex }: { colorName: string; colorHex: string }): boolean {
  return vest.hex === colorHex || comparableVestName(vest.name) === comparableVestName(colorName)
}

/** The team is called by its color. */
export function teamNameOf({ name }: Pick<VestColor, "name">): string {
  return `Time ${name}`
}
