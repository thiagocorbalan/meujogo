import {
  createGroupRequestSchema,
  updateGroupSettingsRequestSchema,
  updateMeRequestSchema,
  type CreateGroupRequest,
  type GoalkeeperMode,
  type RotationMode,
} from "@meujogo/shared"
import { fieldsOf, type CourtFields } from "../courts/court-draft"

export const STEPS = [1, 2, 3, 4] as const
export type Step = (typeof STEPS)[number]
export const LAST_STEP: Step = STEPS[STEPS.length - 1]

export interface GroupAnswers {
  /** What the person is called; asked only when the account has no name. */
  accountName: string
  name: string
  goalkeeperMode: GoalkeeperMode | null
  /** `null` while the field is empty. */
  fieldPlayersPerTeam: number | null
  rotationMode: RotationMode
  venue: CourtFields
}

export const INITIAL_ANSWERS: GroupAnswers = {
  accountName: "",
  name: "",
  goalkeeperMode: null,
  fieldPlayersPerTeam: 4,
  rotationMode: "two_in_a_row",
  venue: fieldsOf(null),
}

/** By the path in the body of `POST /groups`, plus `accountName`. */
export type GroupErrors = Record<string, string>

const FIELDS: Record<Step, readonly (keyof GroupAnswers)[]> = {
  1: ["accountName", "name"],
  2: ["goalkeeperMode"],
  3: ["fieldPlayersPerTeam", "rotationMode"],
  4: ["venue"],
}

const { goalkeeperMode, fieldPlayersPerTeam, rotationMode } = updateGroupSettingsRequestSchema.shape
const answersSchema = createGroupRequestSchema.required().extend({
  accountName: updateMeRequestSchema.shape.name,
  goalkeeperMode,
  fieldPlayersPerTeam,
  rotationMode,
})

export function answersOf(steps: readonly Step[], answers: GroupAnswers): Partial<GroupAnswers> {
  return Object.fromEntries(steps.flatMap((step) => FIELDS[step].map((field) => [field, answers[field]])))
}

/** What stops the person from leaving the step. */
export function errorsOf(step: Step, answers: GroupAnswers, asksAccountName: boolean): GroupErrors {
  const errors: GroupErrors = {}
  for (const field of FIELDS[step]) {
    if (field === "accountName" && !asksAccountName) continue
    const result = answersSchema.shape[field].safeParse(answers[field])
    for (const { path, message } of result.error?.issues ?? []) errors[[field, ...path].join(".")] ??= message
  }
  return errors
}

export function firstMissingStep(answers: GroupAnswers, asksAccountName: boolean): Step {
  return STEPS.find((step) => Object.keys(errorsOf(step, answers, asksAccountName)).length > 0) ?? LAST_STEP
}

/** Refuses invalid answers: the steps check them before. */
export function toRequest(answers: Partial<GroupAnswers>): CreateGroupRequest {
  return createGroupRequestSchema.parse(answers)
}

export function stepOfError(path: string): Step | null {
  const [field] = path.split(".")
  return STEPS.find((step) => FIELDS[step].some((candidate) => candidate === field)) ?? null
}

export function withoutErrorsOf(errors: GroupErrors, fields: readonly string[]): GroupErrors {
  return Object.fromEntries(
    Object.entries(errors).filter(([path]) => !fields.some((field) => path === field || path.startsWith(`${field}.`)))
  )
}

export function readStep(value: string | null): Step | null {
  return STEPS.find((step) => String(step) === value) ?? null
}
