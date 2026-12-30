import { CLOCK_FIELD_TEXTS } from "@meujogo/shared"
import { ValidationFailedError } from "../../../http/validation-failed.error.js"
import {
  InvalidMatchRequestError,
  type MatchRequestField,
} from "../domain/match-errors.js"
import { TEAM_GONE } from "./setup-refusals.js"

const TEXTS: Readonly<Record<MatchRequestField, string>> = {
  ...CLOCK_FIELD_TEXTS,
  teamAId: TEAM_GONE,
  teamBId: TEAM_GONE,
}

/** Answers a refused request as any other invalid field of the body. */
export function throwAsInvalidMatchField(error: unknown): never {
  if (!(error instanceof InvalidMatchRequestError)) throw error
  throw new ValidationFailedError({ [error.field]: [TEXTS[error.field]] })
}
