import { useState } from "react"
import {
  saveSetupRequestSchema,
  type FieldSide,
  type MatchFormat,
  type SaveSetupRequest,
  type Session,
  type StartMatchRequest,
} from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQueryClient } from "@tanstack/react-query"
import { codeOf, fieldErrorsOf } from "../../lib/api-client"
import { isSavingSession, NOT_STARTED_TEXT, SETUP_NOT_SAVED_TEXT, useRereadSession, useSaveSetup, type useStartMatch } from "./session-queries"
import {
  changeVest,
  chooseFormat,
  chooseGoalkeeper,
  chooseTeam,
  draftOf,
  errorsByPlace,
  goalNews,
  hasChanges,
  isDrawn,
  losesGoal,
  missingInMatch,
  NO_EDITS,
  requestOf,
  standingEdits,
  takenVests,
  teamIdsIn,
  undoesGoal,
  withoutTakenVests,
  withoutVenueColors,
  type DrawnSession,
  type EmptyGoal,
  type OpenGoal,
  type GoalChoice,
  type GoalkeeperRequest,
  type MatchTeams,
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
  /** The one that the question is about. */
  match: MatchTeams | null
  /** The format that it would be played in. */
  format: MatchFormat | null
}

/** What was on the screen, or what the question was about, and is not what would be played any more. */
type Outdated = "teams" | "format" | null

const TO_SAVE: Attempt = { intent: "save", leftEmpty: new Set(), question: "none", match: null, format: null }
const TO_START: Attempt = { ...TO_SAVE, intent: "start" }

/** What is to be saved, over what the game has. */
type RequestFor = (game: DrawnSession) => SetupRequestDraft

type SetupOptions = {
  slug: string
  session: DrawnSession
  accountId: string
  canAddToVenue: boolean
  starting: ReturnType<typeof useStartMatch>
}

/**
 * What the person changed until it is saved, and then the goals of the 1st match that are still empty. The match
 * starts once both are settled, when that is what the person asked for.
 */
export function useSetup({ slug, session, accountId, canAddToVenue, starting }: SetupOptions) {
  const queryClient = useQueryClient()
  const saving = useSaveSetup(slug, session.id, accountId)
  const rereading = useRereadSession(slug, session.id, accountId, NOT_STARTED_TEXT)
  const checking = useRereadSession(slug, session.id, accountId, SETUP_NOT_SAVED_TEXT)
  const [chosen, setChosen] = useState<SetupEdits>(NO_EDITS)
  const [errors, setErrors] = useState<SetupErrors>(NO_ERRORS)
  const [news, setNews] = useState("")
  const [attempt, setAttempt] = useState(TO_SAVE)
  const [outdated, setOutdated] = useState<Outdated>(null)

  const [seen, setSeen] = useState(session)

  const standing = standingEdits(session, chosen)
  const taken = takenVests(session, standing)
  const held = withoutTakenVests(session, standing)
  const edits = canAddToVenue ? held : withoutVenueColors(held)
  const draft = draftOf(session, edits)
  const isAsking = attempt.question !== "none"
  const outdatedQuestion = isAsking ? outdatedIn(attempt, session) : null
  const emptyGoal = isAsking && !outdatedQuestion ? firstEmpty(session, attempt.leftEmpty) : null
  if (session !== seen) {
    setSeen(session)
    if (!saving.isPending && losesGoal(seen, session, standing)) setOutdated("teams")
  }
  if (attempt.question === "shown" && outdatedQuestion) setOutdated(outdatedQuestion)
  if (attempt.question === "waiting" && emptyGoal) setAttempt({ ...attempt, question: "shown" })
  // Otherwise the question would come back by itself, over what the person is doing by then.
  if (attempt.question === "shown" && !emptyGoal) closeQuestion()
  /** The teams were drawn again on another device, and what was chosen or sent named the old ones. */
  const haveTeamsChanged =
    outdated === "teams" || standing !== chosen || (saving.isError && namesOldTeam(session, saving.variables))

  const isVestTold = codeOf(saving.error) === "vest_already_taken" && Object.keys(taken).length > 0
  const isUnsaved = hasChanges(session, edits)
  const isSaving = checking.isPending || saving.isPending || rereading.isPending || starting.isPending

  function closeQuestion() {
    setAttempt({ ...attempt, question: "none" })
  }

  function resetOutcome() {
    checking.reset()
    saving.reset()
    rereading.reset()
    starting.reset()
    setOutdated(null)
  }

  function edit(next: SetupEdits, happened = "") {
    // A second tap can come before the screen is drawn again.
    if (isSavingSession(queryClient, slug)) return
    resetOutcome()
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

  /** The request is the whole setup, and what was not changed here must not undo what another device saved. */
  function sendAsItIsNow(requestFor: RequestFor, current: Attempt) {
    checking.mutate(undefined, {
      onSuccess: (latest) => {
        if (!latest || !isDrawn(latest)) return
        const change = changeSince(latest, current)
        if (change) return setOutdated(change)
        // The row of the team tells whose the color is.
        if (Object.keys(takenVests(latest, edits)).length > 0) return
        const isAnswer = current.question !== "none"
        const request = validRequest(latest, requestFor)
        if (request) send(request, current, isAnswer ? undefined : (error) => showErrors(latest, request, fieldErrorsOf(error)))
        else if (isAnswer) setAttempt({ ...current, question: "none" })
      },
    })
  }

  /** What another device did that the person has to see before going on. What they chose themselves stands. */
  function changeSince(latest: DrawnSession, { intent, question, match }: Attempt): Outdated {
    if (namesOldTeam(latest, requestOf(session, edits))) return "teams"
    const isAnswer = question !== "none"
    const shownMatch = isAnswer ? match : draft.match
    // Only saved, the match of another device is kept. To be played, or to have a goal filled, it has to be the one on the screen.
    if ((isAnswer || intent === "start") && !isSameMatch(shownMatch, draftOf(latest, edits).match)) return "teams"
    if (!edits.format && session.matchFormat !== latest.matchFormat) return "format"
    const isGoalTaken = isAnswer && !missingInMatch(latest).some(({ key }) => key === emptyGoal?.key)
    return isGoalTaken || losesGoal(session, latest, edits) || undoesGoal(session, latest, edits) ? "teams" : null
  }

  /** Without one, what is wrong is on the screen. */
  function validRequest(game: DrawnSession, requestFor: RequestFor): SaveSetupRequest | null {
    const request = requestFor(game)
    const parsed = saveSetupRequestSchema.safeParse(request)
    if (parsed.success) return parsed.data
    showErrors(game, request, fieldsOf(parsed.error.issues))
    return null
  }

  function showErrors(game: DrawnSession, request: SetupRequestDraft, fields: Record<string, string>) {
    setErrors(errorsByPlace(request, fields, draftOf(game, edits).match))
  }

  function send(request: SaveSetupRequest, current: Attempt, onRefused?: (error: Error) => void) {
    saving.mutate(request, {
      onSuccess: (saved) => {
        setChosen(NO_EDITS)
        setNews("")
        setOutdated(null)
        toast.success("Preparo salvo.")
        if (isDrawn(saved)) settle(saved, current)
      },
      onError: onRefused,
    })
  }

  /** Asks about the next empty goal or, without any, does what the button was for. `game` is as the API has it now. */
  function settle(game: DrawnSession, current: Attempt) {
    const hasQuestion = askNext(game, current)
    if (!hasQuestion && current.intent === "start" && game.setup.firstMatch) startMatch(game.setup.firstMatch)
  }

  function askNext(game: DrawnSession, current: Attempt): boolean {
    const isMissing = firstEmpty(game, current.leftEmpty) !== null
    setAttempt({ ...current, question: isMissing ? "waiting" : "none", match: game.setup.firstMatch, format: game.matchFormat })
    return isMissing
  }

  /** Somebody can have left a goal, or started the match, since the game on the screen was read. */
  function settleAsItIsNow(current: Attempt) {
    setAttempt({ ...current, question: "none" })
    rereading.mutate(undefined, {
      onSuccess: (latest) => {
        if (!latest || !isDrawn(latest)) return
        const change = outdatedIn({ match: session.setup.firstMatch, format: session.matchFormat }, latest)
        if (change) setOutdated(change)
        else settle(latest, current)
      },
    })
  }

  function startMatch(teams: StartMatchRequest) {
    if (!isSavingSession(queryClient, slug)) starting.mutate(teams)
  }

  function submit(next: Attempt) {
    resetOutcome()
    setAttempt(next)
    setChosen(edits)
    setErrors(NO_ERRORS)
    const requestFor: RequestFor = (game) => requestOf(game, edits)
    if (validRequest(session, requestFor)) sendAsItIsNow(requestFor, next)
  }

  function save() {
    if (!isSavingSession(queryClient, slug)) submit(TO_SAVE)
  }

  function start() {
    if (isSavingSession(queryClient, slug)) return
    if (isUnsaved || !session.setup.firstMatch) return submit(TO_START)
    resetOutcome()
    setErrors(NO_ERRORS)
    settleAsItIsNow(TO_START)
  }

  /** Saves again, now with somebody in the empty goal. */
  function fillGoal(goalkeeper: GoalkeeperRequest) {
    // The sheet can still be tapped on its way out.
    if (!isAsking || isSavingSession(queryClient, slug)) return
    const requestFor: RequestFor = (game) => {
      const saved = requestOf(game, edits)
      return { ...saved, goalkeepers: [...saved.goalkeepers, goalkeeper] }
    }
    // The game changed behind the question: what is wrong shows on the screen, under it.
    if (!validRequest(session, requestFor)) return closeQuestion()
    resetOutcome()
    sendAsItIsNow(requestFor, attempt)
  }

  function leaveEmpty({ key }: OpenGoal) {
    if (!isAsking || isSavingSession(queryClient, slug)) return
    resetOutcome()
    const next = { ...attempt, leftEmpty: new Set([...attempt.leftEmpty, key]) }
    if (!askNext(session, next) && next.intent === "start") settleAsItIsNow(next)
  }

  /** Whoever closes the question did not agree to start the match like that. */
  function dismissGoal(goal: OpenGoal) {
    if (attempt.intent === "start") closeQuestion()
    else leaveEmpty(goal)
  }

  return {
    draft,
    news,
    errors: haveTeamsChanged ? NO_ERRORS : errors,
    /** Why a color chosen here is not on its team. */
    taken,
    failure: isVestTold ? null : checking.error ?? saving.error ?? rereading.error ?? starting.error,
    haveTeamsChanged,
    hasFormatChanged: outdated === "format",
    isUnsaved,
    isSaving,
    isStarting: isSaving && attempt.intent === "start",
    emptyGoal,
    pickVest: (teamId: string, vest: TeamVest) => edit(changeVest(edits, teamId, vest)),
    pickGoalkeeper: (key: string, choice: GoalChoice | null) => edit(chooseGoalkeeper(edits, key, choice)),
    pickTeam,
    pickFormat: (format: MatchFormat) => edit(chooseFormat(session, edits, format)),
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

function outdatedIn({ match, format }: Pick<Attempt, "match" | "format">, now: DrawnSession): Outdated {
  if (!isSameMatch(match, now.setup.firstMatch)) return "teams"
  return format === now.matchFormat ? null : "format"
}

function isSameMatch(one: MatchTeams | null, other: MatchTeams | null): boolean {
  return one?.teamAId === other?.teamAId && one?.teamBId === other?.teamBId
}

function namesOldTeam({ teams }: Session, request: SetupRequestDraft): boolean {
  return teamIdsIn(request).some((teamId) => !teams.some(({ id }) => id === teamId))
}

function fieldsOf(issues: readonly { path: readonly PropertyKey[]; message: string }[]): Record<string, string> {
  return Object.fromEntries(issues.toReversed().map(({ path, message }) => [path.join("."), message]))
}
