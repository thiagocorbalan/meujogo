import { useState } from "react"
import {
  saveSetupRequestSchema,
  type FieldSide,
  type SaveSetupRequest,
  type Session,
  type StartMatchRequest,
} from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQueryClient } from "@tanstack/react-query"
import { fieldErrorsOf } from "../../lib/api-client"
import type { useStartMatch } from "./match-queries"
import { isSavingSession, useSaveSetup } from "./session-queries"
import {
  changeVest,
  chooseGoalkeeper,
  chooseTeam,
  draftOf,
  errorsByPlace,
  goalNews,
  hasChanges,
  isDrawn,
  missingInMatch,
  NO_EDITS,
  requestOf,
  standingEdits,
  teamIdsIn,
  withoutVenueColors,
  type DrawnSession,
  type EmptyGoal,
  type GoalChoice,
  type GoalkeeperRequest,
  type SetupErrors,
  type SetupEdits,
  type SetupRequestDraft,
  type TeamVest,
} from "./setup-draft"

const NO_ERRORS: SetupErrors = { vests: {}, goals: {}, sides: {} }

/** What the last button was for, and how far the question about the empty goals went, which asks about one at a time. */
type Attempt = {
  intent: "save" | "start"
  /** The goals that the person already chose to leave like that. */
  leftEmpty: ReadonlySet<string>
  /** It waits because what was saved gets here before the game that has it. */
  question: "none" | "waiting" | "shown"
}

const TO_SAVE: Attempt = { intent: "save", leftEmpty: new Set(), question: "none" }
const TO_START: Attempt = { ...TO_SAVE, intent: "start" }

type SetupOptions = {
  slug: string
  session: DrawnSession
  email: string
  canAddToVenue: boolean
  starting: ReturnType<typeof useStartMatch>
}

/**
 * What the person changed until it is saved, and then the goals of the 1st match that are still empty. The match
 * starts once both are settled, when that is what the person asked for.
 */
export function useSetup({ slug, session, email, canAddToVenue, starting }: SetupOptions) {
  const queryClient = useQueryClient()
  const saving = useSaveSetup(slug, session.id, email)
  const [chosen, setChosen] = useState<SetupEdits>(NO_EDITS)
  const [errors, setErrors] = useState<SetupErrors>(NO_ERRORS)
  const [news, setNews] = useState("")
  const [attempt, setAttempt] = useState(TO_SAVE)

  const standing = standingEdits(session, chosen)
  const edits = canAddToVenue ? standing : withoutVenueColors(standing)
  const draft = draftOf(session, edits)
  const isAsking = attempt.question !== "none"
  const emptyGoal = isAsking ? firstEmpty(session, attempt.leftEmpty) : null
  if (attempt.question === "waiting" && emptyGoal) setAttempt({ ...attempt, question: "shown" })
  // Otherwise the question would come back by itself, over what the person is doing by then.
  if (attempt.question === "shown" && !emptyGoal) closeQuestion()
  /** The teams were drawn again on another device, and what was chosen or sent named the old ones. */
  const haveTeamsChanged = standing !== chosen || (saving.isError && namesOldTeam(session, saving.variables))

  const isUnsaved = hasChanges(session, edits)
  const isSaving = saving.isPending || starting.isPending

  function closeQuestion() {
    setAttempt({ ...attempt, question: "none" })
  }

  function resetFailures() {
    saving.reset()
    starting.reset()
  }

  function edit(next: SetupEdits, happened = "") {
    // A second tap can come before the screen is drawn again.
    if (isSavingSession(queryClient, slug)) return
    resetFailures()
    setErrors(NO_ERRORS)
    setNews(happened)
    setAttempt(TO_SAVE)
    setChosen(next)
  }

  function pickTeam(side: FieldSide, teamId: string | null) {
    const next = chooseTeam(session, edits, side, teamId)
    const team = draft.teams.find(({ id }) => id === teamId)
    const leftOther = team ? `${team.name} saiu das opções do Time ${side === "a" ? "B" : "A"}.` : ""
    edit(next, `${leftOther} ${goalNews(draft, draftOf(session, next))}`.trim())
  }

  function send(request: SaveSetupRequest, current: Attempt, onRefused?: (error: Error) => void) {
    saving.mutate(request, {
      onSuccess: (saved) => {
        setChosen(NO_EDITS)
        setNews("")
        toast.success("Preparo salvo.")
        if (isDrawn(saved)) settle(saved, current)
      },
      onError: onRefused,
    })
  }

  /** Asks about the next empty goal or, without any, does what the button was for. */
  function settle(game: DrawnSession, current: Attempt) {
    const isMissing = firstEmpty(game, current.leftEmpty) !== null
    setAttempt({ ...current, question: isMissing ? "waiting" : "none" })
    if (!isMissing && current.intent === "start" && game.setup.firstMatch) startMatch(game.setup.firstMatch)
  }

  function startMatch(teams: StartMatchRequest) {
    if (!isSavingSession(queryClient, slug)) starting.mutate(teams)
  }

  function submit(next: Attempt) {
    resetFailures()
    setAttempt(next)
    setChosen(edits)
    const request = requestOf(session, edits)
    const parsed = saveSetupRequestSchema.safeParse(request)
    setErrors(parsed.success ? NO_ERRORS : errorsByPlace(request, fieldsOf(parsed.error.issues), draft.match))
    if (parsed.success) {
      send(parsed.data, next, (error) => setErrors(errorsByPlace(request, fieldErrorsOf(error), draft.match)))
    }
  }

  function save() {
    if (!isSavingSession(queryClient, slug)) submit(TO_SAVE)
  }

  function start() {
    if (isSavingSession(queryClient, slug)) return
    if (isUnsaved || !session.setup.firstMatch) return submit(TO_START)
    resetFailures()
    setErrors(NO_ERRORS)
    settle(session, TO_START)
  }

  /** Saves again, now with somebody in the empty goal. */
  function fillGoal(goalkeeper: GoalkeeperRequest) {
    // The sheet can still be tapped on its way out.
    if (!isAsking || isSavingSession(queryClient, slug)) return
    const saved = requestOf(session, edits)
    const request = { ...saved, goalkeepers: [...saved.goalkeepers, goalkeeper] }
    const parsed = saveSetupRequestSchema.safeParse(request)
    if (parsed.success) return send(parsed.data, attempt)
    // The game changed behind the question: what is wrong shows on the screen, under it.
    closeQuestion()
    setErrors(errorsByPlace(request, fieldsOf(parsed.error.issues), draft.match))
  }

  function leaveEmpty({ key }: EmptyGoal) {
    if (!isAsking) return
    resetFailures()
    settle(session, { ...attempt, leftEmpty: new Set([...attempt.leftEmpty, key]) })
  }

  /** Whoever closes the question did not agree to start the match like that. */
  function dismissGoal(goal: EmptyGoal) {
    if (attempt.intent === "start") closeQuestion()
    else leaveEmpty(goal)
  }

  return {
    draft,
    news,
    errors: haveTeamsChanged ? NO_ERRORS : errors,
    failure: saving.error ?? starting.error,
    haveTeamsChanged,
    isUnsaved,
    isSaving,
    isStarting: isSaving && attempt.intent === "start",
    emptyGoal,
    pickVest: (teamId: string, vest: TeamVest) => edit(changeVest(edits, teamId, vest)),
    pickGoalkeeper: (key: string, choice: GoalChoice | null) => edit(chooseGoalkeeper(edits, key, choice)),
    pickTeam,
    save,
    start,
    fillGoal,
    leaveEmpty,
    dismissGoal,
  }
}

function firstEmpty(session: DrawnSession, skipped: ReadonlySet<string>): EmptyGoal | null {
  return missingInMatch(session).find(({ key }) => !skipped.has(key)) ?? null
}

function namesOldTeam({ teams }: Session, request: SetupRequestDraft): boolean {
  return teamIdsIn(request).some((teamId) => !teams.some(({ id }) => id === teamId))
}

function fieldsOf(issues: readonly { path: readonly PropertyKey[]; message: string }[]): Record<string, string> {
  return Object.fromEntries(issues.toReversed().map(({ path, message }) => [path.join("."), message]))
}
