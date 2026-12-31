import { HttpStatus } from "@nestjs/common"
import type { ApiError } from "@meujogo/shared"
import { apiErrorForStatus } from "../http-error.js"
import { AccountNameRequiredError } from "../kernel/account-name-required.error.js"
import { NotEnoughDefaultVestsError } from "../kernel/default-vests.js"
import {
  ForbiddenError,
  NotFoundError,
  ReauthRequiredError,
  UnauthenticatedError,
  type DomainError,
} from "../kernel/domain-error.js"
import { VenueArchivedError } from "../kernel/venue-archived.error.js"
import { SenderChangedError } from "./sender-changed.error.js"
import { ValidationFailedError } from "./validation-failed.error.js"

export interface DomainErrorResponse {
  status: HttpStatus
  body: ApiError
}

type MessageOfDetails = (details: DomainError["details"]) => string

export type DomainErrorResponses = Readonly<
  Record<string, { status: HttpStatus; message: string | MessageOfDetails }>
>

const COMMON_RESPONSES: DomainErrorResponses = {
  [new UnauthenticatedError().code]: responseForStatus(HttpStatus.UNAUTHORIZED),
  [new ForbiddenError().code]: responseForStatus(HttpStatus.FORBIDDEN),
  [new NotFoundError().code]: responseForStatus(HttpStatus.NOT_FOUND),
  [new ReauthRequiredError().code]: {
    status: HttpStatus.UNAUTHORIZED,
    message: "Entre de novo para continuar.",
  },
  [new ValidationFailedError({}).code]: {
    status: HttpStatus.BAD_REQUEST,
    message: "Confira os campos e tente de novo.",
  },
  [new SenderChangedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Isso foi marcado com outra conta. Entre com ela para enviar.",
  },
  [new AccountNameRequiredError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Antes de continuar, diga como te chamam.",
  },
  [new NotEnoughDefaultVestsError({}).code]: {
    status: HttpStatus.BAD_REQUEST,
    message: "Faltam cores para o máximo de times do grupo.",
  },
  [new VenueArchivedError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Essa quadra está arquivada. Desarquive antes.",
  },
}

const FALLBACK = {
  status: HttpStatus.BAD_REQUEST,
  message: "Não foi possível concluir o pedido.",
}

export function toDomainErrorResponse(
  error: DomainError,
  responses: DomainErrorResponses = {}
): DomainErrorResponse {
  const { code } = error
  const { status, message } =
    responses[code] ?? COMMON_RESPONSES[code] ?? FALLBACK
  const text = typeof message === "string" ? message : message(error.details)
  const details = detailsWithText(error, text)
  return { status, body: { code, message: text, ...(details && { details }) } }
}

function detailsWithText(
  { field, details }: DomainError,
  text: string
): DomainError["details"] {
  return field ? { fields: { [field]: [text] }, ...details } : details
}

function responseForStatus(status: HttpStatus) {
  return { status, message: apiErrorForStatus(status).message }
}
