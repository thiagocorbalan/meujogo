import { useEffect, useState } from "react"
import { comparableVestName, type NextMatch, type VestColor } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQueryClient } from "@tanstack/react-query"
import { codeOf, errorText } from "../../lib/api-client"
import { NOT_FORMED_TEXT, useFormTeam, useRereadNextMatch } from "./next-match-queries"
import { offerChanges, teamNameOf, teamsOf, type NewTeamOffer } from "./next-match-view"
import { isSavingSession } from "./session-queries"
import type { OwnWrite } from "./use-next-match"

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

/** The team that the queue can form. It is only formed with who the person saw in it, and in the color that they saw. */
export function useNewTeam({ slug, sessionId, email, next, ownWrite }: NewTeamOptions) {
  const queryClient = useQueryClient()
  const rereading = useRereadNextMatch(slug, sessionId, email, NOT_FORMED_TEXT)
  const forming = useFormTeam(slug, sessionId, email)
  const { newTeam } = next
  const teams = teamsOf(next)
  const [chosenVest, setChosenVest] = useState<VestColor | null>(null)
  /** Of the offer that is open. */
  const [position, setPosition] = useState<number | null>(null)
  /** Until the screen is drawn with what forming the team changed. */
  const [isForming, setIsForming] = useState(false)
  const [shown, setShown] = useState(newTeam)
  /** In the open offer, on another device. */
  const [changes, setChanges] = useState<readonly string[]>([])
  /** The last offer that went away while it was open, on another device. */
  const [lost, setLost] = useState<{ text: string } | null>(null)

  const isOffered = newTeam !== null && newTeam.position === position
  if (position !== null && !isOffered && !isForming) {
    setPosition(null)
    setLost({ text: newTeam || teams.length >= position ? ALREADY_FORMED_TEXT : QUEUE_TOO_SHORT_TEXT })
  }
  const owner = isForming ? undefined : chosenVest && teams.find((team) => isSameVest(chosenVest, team))
  const vest = owner ? null : chosenVest
  if (isOffered && !isForming && shown !== newTeam) {
    setShown(newTeam)
    const news = shown ? offerChanges(shown, newTeam, vest) : []
    if (news.length > 0) setChanges([...new Set([...changes, ...news])])
  }
  const isBusy = rereading.isPending || isForming

  useEffect(() => {
    if (lost) toast.error(lost.text)
  }, [lost])

  /** For every tap that decides something: whatever was told before it was already read. */
  function forgetNews() {
    rereading.reset()
    forming.reset()
    setChanges([])
  }

  function open() {
    if (!newTeam) return
    forgetNews()
    setShown(newTeam)
    setPosition(newTeam.position)
  }

  function close() {
    if (!isBusy) setPosition(null)
  }

  function chooseVest(color: VestColor) {
    if (isSavingSession(queryClient, slug)) return
    forgetNews()
    setChosenVest(color)
  }

  /** Reads everything again first: it goes on only when nothing changed since the tap. */
  function form() {
    if (!shown || position === null || isSavingSession(queryClient, slug)) return
    forgetNews()
    rereading.mutate(undefined, {
      onSuccess: ({ next: latest }) => {
        const offer = latest?.newTeam
        if (!offer || offer.position !== position || offerChanges(shown, offer, vest).length > 0) return
        if (vest && teamsOf(latest).some((team) => isSameVest(vest, team))) return
        save(shown, position)
      },
    })
  }

  function save(offer: NewTeamOffer, position: number) {
    const { name, hex } = vest ?? offer.vest
    setIsForming(true)
    ownWrite.begin()
    forming.mutate(
      { vest: { name, hex }, position, enteringPlayerIds: offer.players.map(({ id }) => id) },
      {
        onSuccess: (now) => {
          setPosition(null)
          setChosenVest(null)
          setShown({ ...offer, vest: { name, hex } })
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
    changes,
    failure: rereading.error ?? forming.error,
    isForming: isBusy,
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
