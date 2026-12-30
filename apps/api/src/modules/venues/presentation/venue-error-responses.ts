import { HttpStatus } from "@nestjs/common"
import type { DomainErrorResponses } from "../../../http/domain-error-response.js"
import {
  DefaultVenueRequiredError,
  VenueHasSessionsError,
  VenuesBusyError,
} from "../domain/venue-errors.js"

export const VENUE_ERROR_RESPONSES: DomainErrorResponses = {
  [new DefaultVenueRequiredError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Essa é a quadra padrão. Marque outra como padrão antes.",
  },
  [new VenueHasSessionsError().code]: {
    status: HttpStatus.CONFLICT,
    message: "Essa quadra tem jogos no histórico. Dá para arquivar.",
  },
  [new VenuesBusyError().code]: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: "Muita coisa mudando nas quadras agora. Tenta de novo.",
  },
}
