import {
  CLOCK_FIELD_TEXTS,
  EVENT_FIELD_TEXTS,
  SUBSTITUTION_FIELD_TEXTS,
} from "@meujogo/shared"
import { ValidationFailedError } from "../../../http/validation-failed.error.js"
import {
  InvalidMatchRequestError,
  type MatchRequestProblem,
} from "../domain/match-errors.js"
import { TEAM_GONE } from "./setup-refusals.js"

type FieldTexts = Readonly<Record<MatchRequestProblem, string>>

const TEXTS: FieldTexts = {
  ...EVENT_FIELD_TEXTS,
  ...CLOCK_FIELD_TEXTS,
  ...SUBSTITUTION_FIELD_TEXTS,
  teamAId: TEAM_GONE,
  teamBId: TEAM_GONE,
  teamId: "Esse time não jogou essa partida.",
  eventId: "Trocas e lesões não são corrigidas por aqui.",
  leavingPlayerIds: "Escolha só quem está no time que recebe a fila.",
}

/** Answers a refused request as any other invalid field of the body. */
export function throwAsInvalidMatchField(error: unknown): never {
  throwAsInvalidField(error, TEXTS)
}

/** The same for a correction, in which the id is of an event and not of a pause. */
export function throwAsInvalidEventField(error: unknown): never {
  throwAsInvalidField(error, { ...TEXTS, ...EVENT_FIELD_TEXTS })
}

function throwAsInvalidField(error: unknown, texts: FieldTexts): never {
  if (!(error instanceof InvalidMatchRequestError)) throw error
  throw new ValidationFailedError({ [error.field]: [texts[error.problem]] })
}
