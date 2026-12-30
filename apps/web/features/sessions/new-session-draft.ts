import {
  createSessionRequestSchema,
  sessionSameDayErrorSchema,
  type CreateSessionRequest,
  type CurrentSessionResponse,
  type Venue,
} from "@meujogo/shared"
import type { DateTimeFieldProps } from "@meujogo/ui/components/mj/date-time-field"
import { ApiError, codeOf, errorText, fieldErrorsOf } from "../../lib/api-client"
import { toClock, toInstant, type Clock } from "./game-clock"

const COURT_GONE = "Escolha uma das quadras ativas do grupo."

export type NewSessionDraft = Clock & { venueId: string | null }
export type NewSessionErrors = NonNullable<DateTimeFieldProps["errors"]> & { venueId?: string }

type Parsed = { request: CreateSessionRequest; errors?: undefined } | { request?: undefined; errors: NewSessionErrors }

/** The suggestion of the API and the default court, which are missing while they are read. */
export function defaultDraft(
  current: CurrentSessionResponse | undefined,
  courts: readonly Venue[] | undefined
): NewSessionDraft {
  const start = current?.suggestedStartsAt ? toClock(current.suggestedStartsAt) : { date: "", time: "" }
  return { ...start, venueId: courts?.find(({ isDefault }) => isDefault)?.id ?? null }
}

export function parseNewSession({ date, time, venueId }: NewSessionDraft): Parsed {
  const parsed = createSessionRequestSchema.safeParse({ startsAt: toInstant({ date, time }), venueId })
  if (parsed.success) return { request: parsed.data }
  const textOf = (field: keyof CreateSessionRequest) =>
    parsed.error.issues.find(({ path }) => path[0] === field)?.message
  const isOnlyTheHourMissing = date !== "" && time === ""
  return { errors: errorsOf(isOnlyTheHourMissing ? "time" : "date", textOf("startsAt"), textOf("venueId")) }
}

/** What the API refused, on the field that can fix it. Empty when no field can. */
export function refusedFields(error: Error): NewSessionErrors {
  const code = codeOf(error)
  if (code === "session_already_exists") return { time: errorText(error) }
  if (code === "venue_archived") return { venueId: errorText(error) }
  // The court is all that the request points at, and a group that is gone takes the screen away.
  if (code === "not_found") return { venueId: COURT_GONE }
  const { startsAt, venueId } = fieldErrorsOf(error)
  return errorsOf("date", startsAt, venueId)
}

/** The start of the game that is already on the day, when that is why the API refused. */
export function sameDayStart(error: Error | null): string | null {
  if (!(error instanceof ApiError)) return null
  const refusal = sessionSameDayErrorSchema.safeParse(error)
  return refusal.success ? refusal.data.details.startsAt : null
}

function errorsOf(startField: keyof Clock, start: string | undefined, venueId: string | undefined): NewSessionErrors {
  return { ...(start ? { [startField]: start } : {}), ...(venueId ? { venueId } : {}) }
}
