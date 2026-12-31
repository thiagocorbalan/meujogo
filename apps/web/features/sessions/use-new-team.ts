import { useEffect, useState } from "react"
import { comparableVestName, type NextMatch, type Session, type VestColor } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useIsFetching, useQueryClient } from "@tanstack/react-query"
import { codeOf, errorText } from "../../lib/api-client"
import { useFormTeam } from "./next-match-queries"
import { CHANGE_TEXTS } from "./next-match-texts"
import { idsOf, offerChanges, teamNameOf, teamsInGame } from "./next-match-view"
import { isSavingSession, sessionQuery } from "./session-queries"

/** The team can no longer be formed as it was offered. */
const OFFER_GONE_CODES: readonly (string | null)[] = [
  "team_already_formed",
  "team_limit_reached",
  "queue_too_short",
  "match_limit_reached",
  "invalid_transition",
]
const ALREADY_FORMED_TEXT = "Outra pessoa já formou esse time."
/** For who may have done it with a try that got no answer. */
const FORMED_TEXT = "Esse time já foi formado."
const NO_MATCH_TO_COME_TEXT = "A última partida já começou."
const QUEUE_TOO_SHORT_TEXT = "A fila ainda não completa um time."

type NewTeamOptions = {
  slug: string
  session: Session
  accountId: string
  /** Missing until it is read. */
  next: NextMatch | undefined
  /** Called as the team is sent. What it gives back is called after the answer. */
  onForming?: () => (isFormed: boolean) => void
}

/** The team that the queue can form. The API is told who the person saw in it, and refuses to form it with others. */
export function useNewTeam({ slug, session, accountId, next, onForming }: NewTeamOptions) {
  const queryClient = useQueryClient()
  const forming = useFormTeam(slug, session.id, accountId)
  const teams = teamsInGame({ session, next })
  const hasMatchToCome = session.matches.length < session.plannedMatches
  const newTeam = hasMatchToCome && next ? next.newTeam : null
  /** For the offer of that position. */
  const [chosen, setChosen] = useState<{ position: number; vest: VestColor } | null>(null)
  /** Of the offer that is open. */
  const [position, setPosition] = useState<number | null>(null)
  /** Until the screen is drawn with what forming the team changed. */
  const [isForming, setIsForming] = useState(false)
  const [shown, setShown] = useState(newTeam)
  /** In the open offer, on another device. */
  const [changes, setChanges] = useState<readonly string[]>([])
  /** Of the offer that went away while it was open, on another device, until the session tells why. */
  const [lostPosition, setLostPosition] = useState<number | null>(null)
  const [lost, setLost] = useState<{ text: string } | null>(null)
  const isReadingSession = useIsFetching({ queryKey: sessionQuery(slug, session.id).queryKey }) > 0

  const alreadyFormedText = forming.isInDoubt ? FORMED_TEXT : ALREADY_FORMED_TEXT

  const isOffered = newTeam !== null && newTeam.position === position
  if (position !== null && !isOffered && !isForming) {
    setPosition(null)
    setLostPosition(position)
  }
  if (lostPosition !== null && !isReadingSession) {
    setLostPosition(null)
    if (!hasMatchToCome) setLost({ text: NO_MATCH_TO_COME_TEXT })
    else if (newTeam || teams.length >= lostPosition) setLost({ text: alreadyFormedText })
    // With the same people still there, it is the person who can no longer form it.
    else if (!isStillQueued(shown, next)) setLost({ text: QUEUE_TOO_SHORT_TEXT })
  }
  // Not before the session is read, which may have ended and has to tell that the color was lost.
  if (chosen && newTeam?.position !== chosen.position && !isForming && !isReadingSession) setChosen(null)
  const chosenVest = chosen?.vest ?? null
  const owner = isForming ? undefined : chosenVest && teams.find((team) => isSameVest(chosenVest, team))
  const vest = owner ? null : chosenVest
  if (isOffered && !isForming && shown !== newTeam) {
    setShown(newTeam)
    const news = shown ? offerChanges(shown, newTeam, vest) : []
    if (news.length > 0) setChanges([...new Set([...changes, ...news])])
  }

  useEffect(() => {
    if (lost) toast.error(lost.text)
  }, [lost])

  /** For every tap that decides something: whatever was told before it was already read. */
  function forgetNews() {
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
    if (!isForming) setPosition(null)
  }

  function chooseVest(color: VestColor) {
    if (position === null || isSavingSession(queryClient, slug)) return
    forgetNews()
    setChosen({ position, vest: color })
  }

  function form() {
    if (!shown || position === null || isSavingSession(queryClient, slug)) return
    forgetNews()
    const { name, hex } = vest ?? shown.vest
    setIsForming(true)
    const endForming = onForming?.()
    forming.mutate(
      { vest: { name, hex }, position, enteringPlayerIds: idsOf(shown.players) },
      {
        onSuccess: (now) => {
          setPosition(null)
          setChosen(null)
          setShown({ ...shown, vest: { name, hex } })
          toast.success(formedText({ name, hex }, now))
        },
        onError: (error) => {
          const code = codeOf(error)
          if (code === "entering_players_changed") {
            setChanges([CHANGE_TEXTS.entering])
            forming.reset()
          } else if (OFFER_GONE_CODES.includes(code)) {
            setPosition(null)
            if (code === "match_limit_reached") toast.error(NO_MATCH_TO_COME_TEXT)
            else toast.error(code === "team_already_formed" ? alreadyFormedText : errorText(error))
          }
        },
        onSettled: (_, error) => {
          setIsForming(false)
          endForming?.(error === null)
        },
      }
    )
  }

  return {
    /** What can be formed now. */
    available: newTeam,
    /** Stays on the way out. */
    offer: shown,
    isOpen: position !== null,
    vest: vest ?? shown?.vest ?? null,
    /** Whose the color chosen here became, on another device. */
    takenBy: owner ? owner.name : null,
    hasChosenVest: vest !== null,
    changes,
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

function isStillQueued(offer: NextMatch["newTeam"], next: NextMatch | undefined): boolean {
  if (!next || !offer) return true
  return offer.players.every(({ id, position }) =>
    next.queue.some((queued) => queued.id === id && queued.position === position)
  )
}

function isSameVest(vest: VestColor, { colorName, colorHex }: { colorName: string; colorHex: string }): boolean {
  return vest.hex === colorHex || comparableVestName(vest.name) === comparableVestName(colorName)
}
