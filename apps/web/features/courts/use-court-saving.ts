import { useRef, useState } from "react"
import type { CreateVenueRequest, UpdateVenueRequest, Venue } from "@meujogo/shared"
import { useQueryClient } from "@tanstack/react-query"
import { MAYBE_SAVED } from "../../lib/account-errors"
import { mayHaveBeenWritten } from "../../lib/api-client"
import { useAccountId, type ConfirmAccount } from "../access/access-query"
import { differencesFrom } from "./court-draft"
import { createCourt, listCourts, makeCourtDefault, storeCourt, updateCourt, useCourtsMutation } from "./court-queries"

/**
 * The court on the screen: the one of the address or, on the screen of a new one, the one it created.
 * It outlives the list, so that a court somebody else deleted does not take the form with it.
 */
export function useCourt(slug: string, courts: Venue[] | undefined, id: string | null) {
  const queryClient = useQueryClient()
  const accountId = useAccountId()
  const [last, setLast] = useState<Venue | null>(null)
  const live = courts?.find((court) => court.id === (id ?? last?.id))
  if (live && live !== last) setLast(live)

  async function keep(saved: Venue) {
    await storeCourt(queryClient, slug, saved, accountId)
    setLast(saved)
  }

  return { court: live ?? last, keep }
}

type Saving = {
  /** Without a court, the request creates one. */
  court: Venue | null
  request: CreateVenueRequest | UpdateVenueRequest
  shouldBeDefault: boolean
}

type CourtSavingOptions = {
  slug: string
  courts: readonly Venue[] | undefined
  /** Puts the saved court on the screen. */
  keep: (saved: Venue) => Promise<void>
  onDetailsSaved: () => void
}

const UNSAVED_COURT_TEXT = "A quadra não foi salva."
const UNSAVED_DEFAULT_TEXT = "A quadra padrão não mudou."

/** Saves the court and then, on its own, that it is the default one: the second can fail with the first saved. */
export function useCourtSaving({ slug, courts, keep, onDetailsSaved }: CourtSavingOptions) {
  const queryClient = useQueryClient()
  const accountId = useAccountId()
  const creation = useCreation(slug)
  const [wasPartlySaved, setWasPartlySaved] = useState(false)
  const save = useCourtsMutation(slug, {
    unsaved: ({ court, request }: Saving) => {
      if (creation.isLost()) return MAYBE_SAVED
      const isOnlyDefaultMissing = court !== null && Object.keys(differencesFrom(court, request)).length === 0
      return isOnlyDefaultMissing ? UNSAVED_DEFAULT_TEXT : UNSAVED_COURT_TEXT
    },
    write,
  })

  async function write({ court: known, request, shouldBeDefault }: Saving, confirm: ConfirmAccount): Promise<void> {
    setWasPartlySaved(false)
    const isLooking = !known && creation.isLost()
    let current = known ?? (await creation.findLost())
    // Before anything else can fail, or the next try would create it again.
    if (current && !known) await keep(current)

    const missing = current ? differencesFrom(current, request) : request
    if (Object.keys(missing).length > 0) {
      if (isLooking) await confirm(current ? "A última mudança não foi salva." : MAYBE_SAVED)
      current = current
        ? await updateCourt(slug, current.id, missing)
        : await creation.create(request as CreateVenueRequest, courts ?? [])
      await keep(current)
      setWasPartlySaved(true)
    }
    onDetailsSaved()
    if (!current || current.isDefault || !shouldBeDefault) return
    await confirm(UNSAVED_DEFAULT_TEXT)
    await storeCourt(queryClient, slug, await makeCourtDefault(slug, current.id), accountId)
  }

  return { save, wasPartlySaved }
}

/** Creates a court, and recognizes the one whose answer was lost instead of creating it twice. */
function useCreation(slug: string) {
  const lost = useRef<{ request: CreateVenueRequest; knownIds: ReadonlySet<string> } | null>(null)

  function isLost(): boolean {
    return lost.current !== null
  }

  async function findLost(): Promise<Venue | null> {
    if (!lost.current) return null
    const { request, knownIds } = lost.current
    const courts = await listCourts(slug)
    const isTheLostOne = (court: Venue) => Object.keys(differencesFrom(court, request)).length === 0
    const found = courts.find((court) => !knownIds.has(court.id) && isTheLostOne(court)) ?? null
    // One that is not there yet can still arrive.
    if (found) lost.current = null
    return found
  }

  async function create(request: CreateVenueRequest, known: readonly Venue[]): Promise<Venue> {
    try {
      const created = await createCourt(slug, request)
      lost.current = null
      return created
    } catch (error) {
      if (error instanceof Error && mayHaveBeenWritten(error)) {
        lost.current = { request, knownIds: new Set(known.map(({ id }) => id)) }
      }
      throw error
    }
  }

  return { isLost, findLost, create }
}
