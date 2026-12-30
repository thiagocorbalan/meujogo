import { useState } from "react"
import {
  saveSetupRequestSchema,
  type FieldSide,
  type SaveSetupRequest,
  type Session,
} from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { useQueryClient } from "@tanstack/react-query"
import { fieldErrorsOf } from "../../lib/api-client"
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
const NO_GOALS: ReadonlySet<string> = new Set()

/** The question about the empty goals, one at a time. */
type Asking = {
  /** The ones that the person already chose to leave like that. */
  leftEmpty: ReadonlySet<string>
  /** What was saved gets here before the game that has it. */
  wasShown: boolean
}

type SetupOptions = { slug: string; session: DrawnSession; email: string; canAddToVenue: boolean }

/** What the person changed until it is saved, and then the goals of the 1st match that are still empty. */
export function useSetup({ slug, session, email, canAddToVenue }: SetupOptions) {
  const queryClient = useQueryClient()
  const saving = useSaveSetup(slug, session.id, email)
  const [chosen, setChosen] = useState<SetupEdits>(NO_EDITS)
  const [errors, setErrors] = useState<SetupErrors>(NO_ERRORS)
  const [news, setNews] = useState("")
  const [asking, setAsking] = useState<Asking | null>(null)

  const standing = standingEdits(session, chosen)
  const edits = canAddToVenue ? standing : withoutVenueColors(standing)
  const draft = draftOf(session, edits)
  const emptyGoal = asking ? firstEmpty(session, asking.leftEmpty) : null
  if (asking && emptyGoal && !asking.wasShown) setAsking({ ...asking, wasShown: true })
  // Otherwise the question would come back by itself, over what the person is doing by then.
  if (asking?.wasShown && !emptyGoal) setAsking(null)
  /** The teams were drawn again on another device, and what was chosen or sent named the old ones. */
  const haveTeamsChanged = standing !== chosen || (saving.isError && namesOldTeam(session, saving.variables))

  function edit(next: SetupEdits, happened = "") {
    // A second tap can come before the screen is drawn again.
    if (isSavingSession(queryClient, slug)) return
    saving.reset()
    setErrors(NO_ERRORS)
    setNews(happened)
    setAsking(null)
    setChosen(next)
  }

  function pickTeam(side: FieldSide, teamId: string | null) {
    const next = chooseTeam(session, edits, side, teamId)
    const team = draft.teams.find(({ id }) => id === teamId)
    const leftOther = team ? `${team.name} saiu das opções do Time ${side === "a" ? "B" : "A"}.` : ""
    edit(next, `${leftOther} ${goalNews(draft, draftOf(session, next))}`.trim())
  }

  function send(request: SaveSetupRequest, leftEmpty: ReadonlySet<string>, onRefused?: (error: Error) => void) {
    saving.mutate(request, {
      onSuccess: (saved) => {
        setChosen(NO_EDITS)
        setNews("")
        setAsking(isDrawn(saved) && firstEmpty(saved, leftEmpty) ? { leftEmpty, wasShown: false } : null)
        toast.success("Preparo salvo.")
      },
      onError: onRefused,
    })
  }

  function save() {
    if (isSavingSession(queryClient, slug)) return
    saving.reset()
    setChosen(edits)
    const request = requestOf(session, edits)
    const parsed = saveSetupRequestSchema.safeParse(request)
    setErrors(parsed.success ? NO_ERRORS : errorsByPlace(request, fieldsOf(parsed.error.issues), draft.match))
    if (parsed.success) {
      send(parsed.data, NO_GOALS, (error) => setErrors(errorsByPlace(request, fieldErrorsOf(error), draft.match)))
    }
  }

  /** Saves again, now with somebody in the empty goal. */
  function fillGoal(goalkeeper: GoalkeeperRequest) {
    // The sheet can still be tapped on its way out.
    if (!asking || isSavingSession(queryClient, slug)) return
    const saved = requestOf(session, edits)
    const request = { ...saved, goalkeepers: [...saved.goalkeepers, goalkeeper] }
    const parsed = saveSetupRequestSchema.safeParse(request)
    if (parsed.success) return send(parsed.data, asking.leftEmpty)
    // The game changed behind the question: what is wrong shows on the screen, under it.
    setAsking(null)
    setErrors(errorsByPlace(request, fieldsOf(parsed.error.issues), draft.match))
  }

  function leaveEmpty({ key }: EmptyGoal) {
    if (!asking) return
    const leftEmpty = new Set([...asking.leftEmpty, key])
    saving.reset()
    setAsking(firstEmpty(session, leftEmpty) ? { leftEmpty, wasShown: false } : null)
  }

  return {
    draft,
    news,
    errors: haveTeamsChanged ? NO_ERRORS : errors,
    failure: saving.error,
    haveTeamsChanged,
    isUnsaved: hasChanges(session, edits),
    isSaving: saving.isPending,
    emptyGoal,
    pickVest: (teamId: string, vest: TeamVest) => edit(changeVest(edits, teamId, vest)),
    pickGoalkeeper: (key: string, choice: GoalChoice | null) => edit(chooseGoalkeeper(edits, key, choice)),
    pickTeam,
    save,
    fillGoal,
    leaveEmpty,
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
